# AI SQL Assistant

Chat with your database in plain English. Type a question, and the app writes the SQL, runs it, shows the result as a table or chart, and explains it in simple words. You can also upload your own CSV or Excel file and ask questions about it.

## Screenshots

**Login**

![Login screen](screenshots/login.png)

**Welcome screen after login**

![Welcome screen](screenshots/home.png)

**Asking a question: SQL, result table and AI insight**

![Chat with results](screenshots/chat.png)

**Output of a question: SQL, result table and AI insight**

![Chat with results](screenshots/chat1.png)

## Features

- **Natural language to SQL:** ask "Total purchases by city" and get the SQL, the result, and a short explanation
- **Upload your own data:** CSV and Excel (.xlsx) files become a table you can query
- **Tables:** sort by column, search rows, and download results as CSV
- **Charts:** bar, pie and line charts, or say "make a pie chart of this data"
- **Accounts:** register, log in, and a profile page with avatar and usage stats
- **Query history:** your recent questions, saved per user
- **Dark and light themes**, and a layout that works on phones and tablets
- **Reliable AI calls:** if one Gemini model is busy or out of quota, the app tries the next one

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React, Vite, Recharts |
| Backend | Python, Flask, Flask-CORS |
| Database | SQLite |
| AI | Google Gemini API (`google-genai`) |
| Data upload | pandas, openpyxl |
| Login | Werkzeug password hashing, signed tokens (itsdangerous) |

## How it works

1. You type a question in the chat.
2. React sends it to the Flask API together with your login token.
3. Flask gives Gemini your table structure and the question, and Gemini returns a SQL `SELECT` query.
4. Flask runs the query on SQLite and asks Gemini for a short plain-English insight.
5. React shows the insight, the SQL, the result table, and a chart.

## Project structure

```
AI_TextSQL_Assistant/
├── app.py                # Flask API: login, upload, AI and query routes
├── setup_database.py     # Creates the demo database (company.db)
├── requirements.txt      # Python packages
├── .env                  # Your secret keys (not uploaded to GitHub)
└── frontend/
    └── src/
        ├── App.jsx           # Chat screen, tables, charts
        ├── AuthPage.jsx      # Login and register screen
        ├── ProfilePage.jsx   # Profile and usage stats
        └── *.css             # Styles
```

## Getting started

### Requirements

- Python 3.10 or newer
- Node.js 20 or newer
- A free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. Get the code

```bash
git clone https://github.com/rutujachavan7/ai-sql-assistant.git
cd ai-sql-assistant
```

### 2. Set up the backend

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

On macOS or Linux, activate with `source venv/bin/activate` instead.

Create a file named `.env` in the project root:

```
GEMINI_API_KEY=your_gemini_api_key_here
SECRET_KEY=any_long_random_text
```

You can generate a good `SECRET_KEY` with:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Create the demo database and start the server:

```bash
python setup_database.py
python app.py
```

The API runs at `http://127.0.0.1:5000`.

### 3. Set up the frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`, create an account, and start asking questions.

## Example questions

**Demo data:**
- Show all customers
- Show me all customers from Pune
- Total purchases by city
- Show me the top 3 customers by spending

**Your own file:** upload a CSV from the sidebar, then try "Show all data", "How many rows are there?" or "Count rows by city".

## Security

- Passwords are hashed and never stored as plain text
- User accounts are kept in a separate database (`users.db`) that the AI cannot query
- Only `SELECT` queries are allowed, so the AI cannot change or delete data
- Login sessions use signed tokens that expire after 7 days
- API keys stay in `.env`, which is excluded from Git

## Known limitations

- The free Gemini tier has daily request limits, so answers can pause when the quota is used up
- Each user's uploaded file is saved as its own table in `company.db`, which is fine for learning but a larger product would use a separate database per user
- Which file a user is currently querying is kept in server memory, so it resets when the server restarts
- The API address is set for local development (`http://127.0.0.1:5000`)

## Future improvements

- Support for MySQL and PostgreSQL databases
- Save full chat conversations, not only recent questions
- Export charts as images
- Deploy the app online

## Author

**Rutuja Chavan**
[GitHub](https://github.com/rutujachavan7) · [LinkedIn](https://www.linkedin.com/in/rutuja-chavan-282ba5392)