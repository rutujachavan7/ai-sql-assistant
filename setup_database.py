import sqlite3

# Connect (creates the file if it doesn't exist)
conn = sqlite3.connect("company.db")
cursor = conn.cursor()

# Create a customers table
cursor.execute("""
CREATE TABLE IF NOT EXISTS customers (
    customer_id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    email TEXT,
    city TEXT
)
""")

# Create an orders table
cursor.execute("""
CREATE TABLE IF NOT EXISTS orders (
    order_id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    product_name TEXT,
    purchase_amount REAL,
    order_date TEXT,
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
)
""")

# Insert sample customers
cursor.executemany("""
INSERT INTO customers (customer_name, email, city) VALUES (?, ?, ?)
""", [
    ("Rohan Sharma", "rohan@example.com", "Pune"),
    ("Ananya Iyer", "ananya@example.com", "Mumbai"),
    ("Vikram Patil", "vikram@example.com", "Nashik"),
    ("Sneha Kulkarni", "sneha@example.com", "Pune"),
])

# Insert sample orders
cursor.executemany("""
INSERT INTO orders (customer_id, product_name, purchase_amount, order_date) VALUES (?, ?, ?, ?)
""", [
    (1, "Laptop", 55000, "2026-01-15"),
    (1, "Mouse", 800, "2026-02-10"),
    (2, "Keyboard", 1500, "2026-01-20"),
    (3, "Monitor", 12000, "2026-03-05"),
    (4, "Laptop", 60000, "2026-03-12"),
    (2, "Headphones", 2500, "2026-04-01"),
])

conn.commit()
conn.close()
print("Database created successfully!")