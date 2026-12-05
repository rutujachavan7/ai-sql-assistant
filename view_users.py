import sqlite3

conn = sqlite3.connect("users.db")
conn.row_factory = sqlite3.Row

rows = conn.execute(
    "SELECT id, name, email, avatar, questions_asked, files_uploaded, created_at, last_login "
    "FROM users ORDER BY id"
).fetchall()
conn.close()

print(f"Total users: {len(rows)}\n")
for r in rows:
    print(dict(r))