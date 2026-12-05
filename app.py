import pandas as pd
import json
import re
import time
import random
import traceback
import sqlite3
import os
from functools import wraps
from flask import Flask, request, jsonify, g
from google import genai
from google.genai import types
from dotenv import load_dotenv
from flask_cors import CORS
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from werkzeug.security import generate_password_hash, check_password_hash

# Load environment variables from .env
load_dotenv()

# Gemini client with a short timeout (12 seconds) and no hidden retries
client = genai.Client(
    api_key=os.getenv("GEMINI_API_KEY"),
    http_options=types.HttpOptions(
        timeout=12000,  # milliseconds
        retry_options=types.HttpRetryOptions(attempts=1),
    ),
)

app = Flask(__name__)
CORS(app)

# ---------- Login settings ----------

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    SECRET_KEY = "dev-only-secret-change-me"
    print("WARNING: SECRET_KEY is missing in .env, using an insecure development key.")

serializer = URLSafeTimedSerializer(SECRET_KEY)
TOKEN_MAX_AGE = 7 * 24 * 60 * 60  # login stays valid for 7 days

USERS_DB = "users.db"  # separate from company.db, so the AI can never query it
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
AVATARS = ["🦊", "🐼", "🐯", "🦄", "🐙", "🦉", "🐬", "🐸"]

# ---------- AI settings ----------

# Models to try, in order. If one fails, we move to the next.
MODEL_FALLBACKS = [
    "gemini-3.6-flash",
    "gemini-3.7-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
]

MAX_TOTAL_SECONDS = 30  # stop trying after this long, so the chat never loads forever

# Each logged-in user has their own uploaded file: {user_id: {"table_name": ..., "schema_text": ...}}
user_uploads = {}

# Describe our default database structure so Gemini knows what it's working with
DB_SCHEMA = """
Table: customers
- customer_id (INTEGER, primary key)
- customer_name (TEXT)
- email (TEXT)
- city (TEXT)

Table: orders
- order_id (INTEGER, primary key)
- customer_id (INTEGER, foreign key -> customers.customer_id)
- product_name (TEXT)
- purchase_amount (REAL)
- order_date (TEXT, format YYYY-MM-DD)
"""


# ---------- Users database ----------

def get_users_db():
    conn = sqlite3.connect(USERS_DB)
    conn.row_factory = sqlite3.Row
    return conn


def init_users_db():
    conn = get_users_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            avatar TEXT NOT NULL DEFAULT '🦊',
            questions_asked INTEGER NOT NULL DEFAULT 0,
            files_uploaded INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_login TEXT
        )
    """)
    conn.commit()
    conn.close()


init_users_db()


def user_to_dict(row):
    """Only safe fields: never includes the password hash."""
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "avatar": row["avatar"],
        "questions_asked": row["questions_asked"],
        "files_uploaded": row["files_uploaded"],
        "created_at": row["created_at"],
        "last_login": row["last_login"],
    }


def bump_stat(user_id, column):
    if column not in ("questions_asked", "files_uploaded"):
        return
    conn = get_users_db()
    conn.execute(f"UPDATE users SET {column} = {column} + 1 WHERE id = ?", (user_id,))
    conn.commit()
    conn.close()


def login_required(f):
    """Blocks the request unless it carries a valid login token."""
    @wraps(f)
    def wrapper(*args, **kwargs):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return jsonify({"error": "Please log in to continue."}), 401

        try:
            payload = serializer.loads(auth[7:], max_age=TOKEN_MAX_AGE)
        except SignatureExpired:
            return jsonify({"error": "Your session has expired. Please log in again."}), 401
        except BadSignature:
            return jsonify({"error": "Invalid session. Please log in again."}), 401

        conn = get_users_db()
        row = conn.execute("SELECT * FROM users WHERE id = ?", (payload["uid"],)).fetchone()
        conn.close()

        if row is None:
            return jsonify({"error": "Account not found. Please log in again."}), 401

        g.user = row
        return f(*args, **kwargs)
    return wrapper


def get_upload(user_id):
    return user_uploads.get(user_id, {"table_name": None, "schema_text": None})


# ---------- AI helpers ----------

def call_gemini(prompt):
    """Tries each model in MODEL_FALLBACKS until one gives a real answer."""
    start = time.time()
    last_error = None

    for model_name in MODEL_FALLBACKS:
        if time.time() - start > MAX_TOTAL_SECONDS:
            break
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt
            )
            text = response.text
            if not text or not text.strip():
                raise ValueError("Gemini returned an empty response")
            print(f"Gemini answered using: {model_name} ({time.time() - start:.1f}s)")
            return text.strip()
        except Exception as e:
            last_error = e
            print(f"{model_name} failed after {time.time() - start:.1f}s: {str(e)[:200]}")
            continue  # try the next model, whatever the error was

    raise last_error or Exception("All AI models are unavailable right now. timeout")


def extract_json(text):
    """Finds the JSON object inside Gemini's reply, even if extra text surrounds it."""
    text = text.replace("```json", "").replace("```", "").strip()
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if match:
        return json.loads(match.group(0))
    raise ValueError("No JSON found in AI reply")


def generate_sql_and_intent(question, schema):
    """Single Gemini call: decides if it's a data question AND generates SQL if so."""
    prompt = f"""
You are a SQL expert and friendly data assistant.

Database schema (use ONLY these table and column names, exactly as written):
{schema}

Given the user's question, respond with ONLY a valid JSON object (no markdown, no backticks) in this exact format:
{{"is_data_question": true or false, "sql": "the SELECT query, or empty string if not a data question", "reply": "if not a data question, a brief warm 1-2 sentence reply here, else empty string"}}

Rules:
- Only use SELECT queries — never DROP, DELETE, UPDATE, or INSERT.
- If the question is a greeting, small talk, or unrelated to the data, set is_data_question to false and write a brief warm reply reminding them they can ask about their data.
- If the user's wording is slightly different from a column name (for example "customer name" when the column is "name"), pick the closest matching column from the schema.

Question: {question}
"""

    text = call_gemini(prompt)

    try:
        return extract_json(text)
    except Exception:
        # If the reply wasn't JSON, treat it as plain SQL
        plain = text.replace("```sql", "").replace("```", "").strip()
        return {"is_data_question": True, "sql": plain, "reply": ""}


def generate_summary(question, columns, rows):
    if not rows:
        return "No matching data was found for this question."

    preview_rows = rows[:10]

    prompt = f"""
You are a data analyst. Based on the question and the SQL result data below,
write a short, clear, human-readable summary (2-3 sentences max).
Do not mention SQL or databases. Just explain the insight in plain English.

Question: {question}
Columns: {columns}
Data (up to 10 rows): {preview_rows}
"""

    return call_gemini(prompt)


def run_query(sql_query):
    if not sql_query.strip().lower().startswith("select"):
        return {"error": "Only SELECT queries are allowed."}

    conn = sqlite3.connect("company.db")
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        cursor.execute(sql_query)
        rows = cursor.fetchall()
        columns = [description[0] for description in cursor.description]
        results = [dict(zip(columns, row)) for row in rows]
        conn.close()
        return {"columns": columns, "rows": results}
    except Exception as e:
        conn.close()
        return {"error": str(e)}


# ---------- Account routes ----------

@app.route("/register", methods=["POST"])
def register():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if len(name) < 2:
        return jsonify({"error": "Please enter your name (at least 2 characters)."}), 400
    if not EMAIL_RE.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters."}), 400

    conn = get_users_db()
    try:
        cursor = conn.execute(
            "INSERT INTO users (name, email, password_hash, avatar, last_login) "
            "VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)",
            (name, email, generate_password_hash(password), random.choice(AVATARS)),
        )
        conn.commit()
        user_id = cursor.lastrowid
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({"error": "An account with this email already exists."}), 409

    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()

    return jsonify({
        "token": serializer.dumps({"uid": user_id}),
        "user": user_to_dict(row),
    })


@app.route("/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    conn = get_users_db()
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()

    # Same message for "no such email" and "wrong password", so nobody can guess which emails exist
    if row is None or not check_password_hash(row["password_hash"], password):
        conn.close()
        return jsonify({"error": "Incorrect email or password."}), 401

    conn.execute("UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?", (row["id"],))
    conn.commit()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
    conn.close()

    return jsonify({
        "token": serializer.dumps({"uid": row["id"]}),
        "user": user_to_dict(row),
    })


@app.route("/me", methods=["GET", "PUT"])
@login_required
def me():
    if request.method == "PUT":
        data = request.get_json() or {}
        name = (data.get("name") or g.user["name"]).strip()
        avatar = data.get("avatar") or g.user["avatar"]

        if len(name) < 2:
            return jsonify({"error": "Please enter your name (at least 2 characters)."}), 400
        if avatar not in AVATARS:
            return jsonify({"error": "Please choose one of the available avatars."}), 400

        conn = get_users_db()
        conn.execute("UPDATE users SET name = ?, avatar = ? WHERE id = ?", (name, avatar, g.user["id"]))
        conn.commit()
        conn.close()

    conn = get_users_db()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (g.user["id"],)).fetchone()
    conn.close()

    return jsonify({"user": user_to_dict(row), "avatars": AVATARS})


# ---------- Data routes (login required) ----------

@app.route("/reset", methods=["POST"])
@login_required
def reset_to_demo():
    user_uploads.pop(g.user["id"], None)
    return jsonify({"message": "Switched back to demo data."})


@app.route("/upload", methods=["POST"])
@login_required
def upload_file():
    if "file" not in request.files:
        return jsonify({"error": "No file provided."}), 400

    file = request.files["file"]
    filename = (file.filename or "").lower()

    try:
        if filename.endswith(".csv"):
            df = pd.read_csv(file)
        elif filename.endswith(".xlsx"):
            df = pd.read_excel(file)
        else:
            return jsonify({"error": "Only .csv and .xlsx files are supported."}), 400

        df.columns = [c.strip().replace(" ", "_").lower() for c in df.columns]

        table_name = f"uploaded_data_{g.user['id']}"

        conn = sqlite3.connect("company.db")
        df.to_sql(table_name, conn, if_exists="replace", index=False)
        conn.close()

        columns_desc = "\n".join(
            f"- {col} ({str(dtype)})" for col, dtype in zip(df.columns, df.dtypes)
        )
        schema_text = f"Table: {table_name}\n{columns_desc}"

        user_uploads[g.user["id"]] = {"table_name": table_name, "schema_text": schema_text}
        bump_stat(g.user["id"], "files_uploaded")

        return jsonify({
            "message": f"Uploaded successfully. {len(df)} rows loaded.",
            "table_name": table_name,
            "columns": list(df.columns),
            "row_count": len(df)
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 400


@app.route("/ask", methods=["POST"])
@login_required
def ask():
    data = request.get_json() or {}
    question = (data.get("question") or "").strip()

    if not question:
        return jsonify({"error": "Please provide a question."}), 400

    upload = get_upload(g.user["id"])
    schema = upload["schema_text"] if upload["schema_text"] else DB_SCHEMA
    active_source = "uploaded_data" if upload["schema_text"] else "demo"

    try:
        parsed = generate_sql_and_intent(question, schema)
    except Exception as e:
        error_text = str(e)
        print("---- Error while processing question ----")
        traceback.print_exc()  # full details stay in the Flask terminal

        if "RESOURCE_EXHAUSTED" in error_text or "429" in error_text:
            friendly = "I've used up the free AI quota for now. Please wait a minute and try again, or try again tomorrow."
        elif "503" in error_text or "UNAVAILABLE" in error_text or "imeout" in error_text or "timed out" in error_text:
            friendly = "The AI service is very busy right now. Please try again in a few moments."
        else:
            friendly = "Something went wrong while processing your question. Please try again."

        return jsonify({
            "question": question,
            "sql_query": "",
            "result": None,
            "summary": friendly,
            "active_source": active_source
        })

    bump_stat(g.user["id"], "questions_asked")  # counts only questions the AI actually answered

    if not parsed.get("is_data_question"):
        return jsonify({
            "question": question,
            "sql_query": "",
            "result": None,
            "summary": parsed.get("reply") or "Hi! Ask me something about your data.",
            "active_source": active_source
        })

    sql_query = (parsed.get("sql") or "").strip()
    result = run_query(sql_query)

    summary = ""
    if "rows" in result:
        try:
            summary = generate_summary(question, result["columns"], result["rows"])
        except Exception:
            summary = ""  # if the summary call fails, still show the table

    return jsonify({
        "question": question,
        "sql_query": sql_query,
        "result": result,
        "summary": summary,
        "active_source": active_source
    })


if __name__ == "__main__":
    app.run(debug=True)