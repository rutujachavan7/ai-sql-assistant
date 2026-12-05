import { useState, useRef, useEffect, useMemo } from "react";
import {
  BarChart, Bar, PieChart, Pie, Cell, LineChart, Line,
  XAxis, YAxis, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import AuthPage from "./AuthPage";
import ProfilePage from "./ProfilePage";
import "./App.css";

const API = "http://127.0.0.1:5000";

const DEMO_SCHEMA = [
  { table: "customers", columns: ["customer_id", "customer_name", "email", "city"] },
  { table: "orders", columns: ["order_id", "customer_id", "product_name", "purchase_amount", "order_date"] },
];

const DEMO_SUGGESTIONS = [
  { icon: "👥", text: "Show all customers" },
  { icon: "📍", text: "Show me all customers from Pune" },
  { icon: "💰", text: "Total purchases by city" },
  { icon: "🏆", text: "Show me the top 3 customers by spending" },
];

// Suggestions built from the uploaded file's own columns
const uploadSuggestions = (columns) => {
  const groupCol =
    columns.find((c) => /city|state|country|category|type|status|department|region/i.test(c)) ||
    columns[1] ||
    columns[0] ||
    "column";
  return [
    { icon: "📄", text: "Show all data" },
    { icon: "🔢", text: "How many rows are there?" },
    { icon: "📊", text: `Count rows by ${groupCol}` },
    { icon: "🔍", text: "Show the first 5 rows" },
  ];
};

const THINKING_STEPS = [
  "Understanding your question…",
  "Writing the SQL…",
  "Running the query…",
  "Preparing insights…",
];

const COLORS = ["#2FB5AE", "#E8A33D", "#6C8EEF", "#E36F6F", "#9B7EDE", "#4CAF50", "#F28CB1", "#8D8D8D"];
const CHART_TYPES = ["bar", "pie", "line"];
const PAGE_SIZE = 10;

// Columns like customer_id, zip or phone are numbers, but not worth charting or formatting
const isIdLike = (name) => /(^id$|_id$|^id_|zip|phone|pin)/i.test(name);

const detectChartRequest = (text) => {
  const t = text.toLowerCase();
  if (!/chart|graph|plot/.test(t)) return null;
  if (t.includes("pie") || t.includes("donut")) return "pie";
  if (t.includes("line")) return "line";
  return "bar";
};

// "make a pie chart of this data" refers to the previous result
const refersToPreviousResult = (text) => /\b(this|that|it|above|same|previous|last)\b/i.test(text);

const getChartData = (result) => {
  if (!result?.rows?.length) return null;
  const { columns, rows } = result;

  const numCol = columns.find((c) => typeof rows[0][c] === "number" && !isIdLike(c));
  const textCol = columns.find((c) => typeof rows[0][c] === "string");

  if (numCol) {
    const labelCol = textCol || columns[0];
    return { data: rows.slice(0, 8).map((r) => ({ name: String(r[labelCol]), value: r[numCol] })) };
  }

  if (textCol) {
    // No numbers in the result: count how many rows share each value
    const counts = {};
    rows.forEach((r) => {
      const key = String(r[textCol]);
      counts[key] = (counts[key] || 0) + 1;
    });
    return { data: Object.entries(counts).slice(0, 8).map(([name, value]) => ({ name, value })) };
  }

  return null;
};

const formatCell = (col, value) => {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number" && !isIdLike(col)) {
    return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  return String(value);
};

// Downloads a query result as a .csv file (opens correctly in Excel)
const downloadCSV = (result) => {
  const escapeCell = (value) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  const lines = [
    result.columns.map(escapeCell).join(","),
    ...result.rows.map((row) => result.columns.map((col) => escapeCell(row[col])).join(",")),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "query_results.csv";
  link.click();
  URL.revokeObjectURL(url);
};

const tooltipStyles = {
  contentStyle: {
    background: "var(--card-bg)",
    border: "1px solid var(--card-border)",
    borderRadius: 8,
    color: "var(--text)",
    fontSize: 12,
  },
  itemStyle: { color: "var(--text)" },
  labelStyle: { color: "var(--text-soft)" },
};

const renderChart = (chart, type) => {
  if (type === "pie") {
    return (
      <PieChart>
        <Pie data={chart.data} dataKey="value" nameKey="name" outerRadius={80} label>
          {chart.data.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip {...tooltipStyles} />
        <Legend />
      </PieChart>
    );
  }

  if (type === "line") {
    return (
      <LineChart data={chart.data}>
        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip {...tooltipStyles} />
        <Line type="monotone" dataKey="value" stroke="#2FB5AE" strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    );
  }

  return (
    <BarChart data={chart.data}>
      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
      <YAxis tick={{ fontSize: 11 }} />
      <Tooltip {...tooltipStyles} cursor={{ fill: "rgba(127,127,127,0.12)" }} />
      <Bar dataKey="value" fill="#2FB5AE" radius={[5, 5, 0, 0]} />
    </BarChart>
  );
};

/* ---------- Small components ---------- */

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard not available, ignore
    }
  };

  return (
    <button className="copy-btn" onClick={handleCopy}>
      {copied ? "Copied ✓" : "Copy"}
    </button>
  );
}

function ThinkingBubble() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setStep((s) => Math.min(s + 1, THINKING_STEPS.length - 1));
    }, 1500);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="bubble-row bubble-row-assistant">
      <div className="avatar avatar-assistant">AI</div>
      <div className="bubble bubble-assistant bubble-thinking">
        <span className="dot" /><span className="dot" /><span className="dot" />
        <span className="thinking-text">{THINKING_STEPS[step]}</span>
      </div>
    </div>
  );
}

// Result table with sorting, searching and "show more"
function ResultTable({ result }) {
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState("asc");
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);

  const { columns, rows } = result;

  const processed = useMemo(() => {
    let out = rows;
    const q = filter.trim().toLowerCase();
    if (q) {
      out = out.filter((r) => columns.some((c) => String(r[c] ?? "").toLowerCase().includes(q)));
    }
    if (sortCol) {
      out = [...out].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        const cmp =
          typeof av === "number" && typeof bv === "number"
            ? av - bv
            : String(av).localeCompare(String(bv), undefined, { numeric: true });
        return sortDir === "asc" ? cmp : -cmp;
      });
    }
    return out;
  }, [rows, columns, filter, sortCol, sortDir]);

  const visible = showAll ? processed : processed.slice(0, PAGE_SIZE);

  const toggleSort = (col) => {
    if (sortCol === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  return (
    <div className="table-card">
      <div className="table-toolbar">
        <span className="meta-chip">
          {rows.length} {rows.length === 1 ? "row" : "rows"} · {columns.length} {columns.length === 1 ? "column" : "columns"}
        </span>
        <div className="table-toolbar-right">
          {rows.length > 5 && (
            <input
              className="table-search"
              type="text"
              placeholder="Search rows…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          <button className="download-btn" onClick={() => downloadCSV(result)}>⬇ CSV</button>
        </div>
      </div>

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col}>
                  <button className="th-btn" onClick={() => toggleSort(col)}>
                    {col}
                    <span className="sort-icon">
                      {sortCol === col ? (sortDir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, r) => (
              <tr key={r}>
                {columns.map((col) => (
                  <td key={col}>{formatCell(col, row[col])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {processed.length === 0 && <p className="table-empty">No rows match your search.</p>}

      {processed.length > PAGE_SIZE && (
        <div className="table-footer">
          <span>Showing {visible.length} of {processed.length}</span>
          <button className="link-btn" onClick={() => setShowAll((s) => !s)}>
            {showAll ? "Show less" : "Show all"}
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Chat screen (shown only after login) ---------- */

function ChatApp({ token, user, onLogout, onUserUpdate }) {
  const [view, setView] = useState("chat"); // "chat" or "profile"
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dataSource, setDataSource] = useState("demo");
  const [tableSchema, setTableSchema] = useState(DEMO_SCHEMA);
  const [uploading, setUploading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "dark");

  // Each user has their own recent-queries list
  const historyKey = `query_history_${user.id}`;
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(historyKey) || "[]");
    } catch {
      return [];
    }
  });

  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  const firstName = (user.name || "there").split(" ")[0];

  const suggestions =
    dataSource === "uploaded_data"
      ? uploadSuggestions(tableSchema[0]?.columns || [])
      : DEMO_SUGGESTIONS;

  // Sends a request to Flask with the login token attached
  const authFetch = async (path, options = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      onLogout(); // session expired or invalid: back to the login screen
    }
    return response;
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, view]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  // Make the input box grow as the user types
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [question, view]);

  const toggleTheme = () => setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  const closeDrawers = () => {
    setSidebarOpen(false);
    setPanelOpen(false);
  };

  const openProfile = () => {
    setView("profile");
    closeDrawers();
  };

  const saveToHistory = (q) => {
    setHistory((prev) => {
      const updated = [{ question: q, time: new Date().toLocaleTimeString() }, ...prev].slice(0, 8);
      localStorage.setItem(historyKey, JSON.stringify(updated));
      return updated;
    });
  };

  const setChartType = (index, type) => {
    setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, chartType: type } : m)));
  };

  const insertColumn = (col) => {
    setView("chat");
    setQuestion((prev) => (prev ? `${prev} ${col}` : col));
    closeDrawers();
    setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const newChat = () => {
    setView("chat");
    setMessages([]);
    setQuestion("");
    closeDrawers();
  };

  const askQuestion = async (overrideQuestion) => {
    const trimmed = (overrideQuestion ?? question).trim();
    if (!trimmed || loading) return;

    closeDrawers();
    setView("chat");
    const chartRequest = detectChartRequest(trimmed);

    // "make a pie chart of this data": chart the last result in the browser, no AI call
    if (chartRequest && refersToPreviousResult(trimmed)) {
      const lastResultMsg = [...messages]
        .reverse()
        .find((m) => m.type === "assistant" && m.result?.rows?.length > 0);

      setMessages((prev) => [
        ...prev,
        { type: "user", text: trimmed },
        lastResultMsg
          ? {
              type: "assistant",
              chartOnly: true,
              result: lastResultMsg.result,
              chartType: chartRequest,
              summary: `Here is that data as a ${chartRequest} chart.`,
            }
          : { type: "assistant", summary: "Ask a data question first, and then I can turn the result into a chart." },
      ]);
      setQuestion("");
      return;
    }

    setMessages((prev) => [...prev, { type: "user", text: trimmed }]);
    setQuestion("");
    setLoading(true);

    try {
      const response = await authFetch("/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });

      if (response.status === 401) return;

      const data = await response.json();

      if (data.error) {
        setMessages((prev) => [...prev, { type: "assistant", error: data.error }]);
        return;
      }

      setDataSource(data.active_source || "demo");

      if (data.sql_query) {
        saveToHistory(trimmed);
      }

      setMessages((prev) => [
        ...prev,
        {
          type: "assistant",
          sql: data.sql_query || "",
          summary: data.summary || "",
          result: data.result || null,
          error: data.result?.error || null,
          chartType: chartRequest || "bar",
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { type: "assistant", error: "Could not reach the server. Is Flask running?" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      askQuestion();
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setView("chat");
    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await authFetch("/upload", {
        method: "POST",
        body: formData,
      });

      if (response.status === 401) return;

      const data = await response.json();

      if (data.error) {
        setMessages((prev) => [...prev, { type: "assistant", error: data.error }]);
      } else {
        setDataSource("uploaded_data");
        setTableSchema([{ table: data.table_name || "uploaded_data", columns: data.columns }]);
        setMessages((prev) => [
          ...prev,
          { type: "assistant", summary: `${data.message} Columns: ${data.columns.join(", ")}.` },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [...prev, { type: "assistant", error: "Upload failed. Is Flask running?" }]);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const switchToDemo = async () => {
    try {
      const response = await authFetch("/reset", { method: "POST" });
      if (response.status === 401) return;
      setDataSource("demo");
      setTableSchema(DEMO_SCHEMA);
      setMessages((prev) => [...prev, { type: "assistant", summary: "Switched back to the demo dataset." }]);
    } catch (err) {
      setMessages((prev) => [...prev, { type: "assistant", error: "Could not reach the server." }]);
    }
  };

  const renderChartBlock = (msg, index) => {
    if (!(msg.result?.rows?.length > 0)) return null;
    const chart = getChartData(msg.result);

    if (!chart) {
      return msg.chartOnly ? <p className="table-empty">This data has nothing to chart.</p> : null;
    }

    const type = msg.chartType || "bar";

    return (
      <div className="chart-wrap">
        <div className="chart-tabs">
          {CHART_TYPES.map((t) => (
            <button
              key={t}
              className={`chart-tab ${type === t ? "chart-tab-active" : ""}`}
              onClick={() => setChartType(index, t)}
            >
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <ResponsiveContainer width="100%" height={240}>
          {renderChart(chart, type)}
        </ResponsiveContainer>
      </div>
    );
  };

  return (
    <div className="app-shell">
      {(sidebarOpen || panelOpen) && <div className="backdrop" onClick={closeDrawers} />}

      {/* LEFT SIDEBAR */}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <span className="brand-mark">✦</span>
          <div>
            <div className="brand-title">AI SQL Assistant</div>
            <div className="brand-subtitle">Chat with your database</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            className={`nav-item ${view === "chat" ? "nav-item-active" : ""}`}
            onClick={() => {
              setView("chat");
              closeDrawers();
            }}
          >
            💬 Chat
          </button>
          <button className="nav-item" onClick={newChat}>＋ New chat</button>
          <button
            className={`nav-item ${view === "profile" ? "nav-item-active" : ""}`}
            onClick={openProfile}
          >
            👤 Profile
          </button>
          <button
            className="nav-item"
            onClick={() => {
              closeDrawers();
              fileInputRef.current?.click();
            }}
            disabled={uploading}
          >
            📤 {uploading ? "Uploading..." : "Upload File"}
          </button>
          <input type="file" accept=".csv,.xlsx" ref={fileInputRef} onChange={handleFileChange} style={{ display: "none" }} />
        </nav>

        <div className="sidebar-footer">
          <button className="user-card" onClick={openProfile} title="Open your profile">
            <div className="user-avatar">{user.avatar || "🦊"}</div>
            <div className="user-info">
              <div className="user-name">{user.name}</div>
              <div className="user-email">{user.email}</div>
            </div>
          </button>
          <button className="theme-toggle-sidebar" onClick={toggleTheme}>
            {theme === "dark" ? "☀️ Light mode" : "🌙 Dark mode"}
          </button>
          <button className="logout-btn" onClick={onLogout}>Log out</button>
          <div className="powered-by">Gemini · Flask · SQLite</div>
        </div>
      </aside>

      {/* CENTER: chat or profile */}
      <main className="chat-main">
        <header className="chat-header">
          <div className="chat-header-left">
            <button className="icon-btn" aria-label="Open menu" onClick={() => setSidebarOpen(true)}>☰</button>
            <h1>{view === "profile" ? "Profile" : "Chat"}</h1>
          </div>
          {view === "chat" && (
            <div className="chat-header-right">
              <span className={`source-badge ${dataSource === "uploaded_data" ? "source-badge-active" : ""}`}>
                {dataSource === "uploaded_data" ? "📄 Your file" : "🗃️ Demo data"}
              </span>
              {dataSource === "uploaded_data" && (
                <button className="link-btn" onClick={switchToDemo}>Reset</button>
              )}
              <button className="icon-btn" aria-label="Open info panel" onClick={() => setPanelOpen(true)}>ℹ️</button>
            </div>
          )}
        </header>

        {view === "profile" ? (
          <ProfilePage
            user={user}
            authFetch={authFetch}
            onUserUpdate={onUserUpdate}
            onLogout={onLogout}
          />
        ) : (
          <>
            <div className="chat-thread">
              <div className="thread-inner">
                {messages.length === 0 && !loading && (
                  <div className="hero">
                    <div className="hero-mark">✦</div>
                    <h2>Hi {firstName}, what would you like to know?</h2>
                    <p>Ask in plain English. I'll write the SQL, run it, and explain the result.</p>
                    <div className="suggestion-grid">
                      {suggestions.map((s) => (
                        <button className="suggestion-card" key={s.text} onClick={() => askQuestion(s.text)}>
                          <span className="suggestion-icon">{s.icon}</span>
                          <span>{s.text}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((msg, i) => {
                  if (msg.type === "user") {
                    return (
                      <div className="bubble-row bubble-row-user" key={i}>
                        <div className="bubble bubble-user">{msg.text}</div>
                        <div className="avatar avatar-user">You</div>
                      </div>
                    );
                  }

                  const hasData = !msg.chartOnly && msg.result?.rows?.length > 0;

                  return (
                    <div className="bubble-row bubble-row-assistant" key={i}>
                      <div className="avatar avatar-assistant">AI</div>
                      <div className="bubble bubble-assistant">
                        {msg.error ? (
                          <p className="bubble-error">{msg.error}</p>
                        ) : (
                          <>
                            {msg.summary && (
                              <div className={hasData ? "insight" : "plain-reply"}>
                                {hasData && <span className="insight-label">✦ AI Insight</span>}
                                <p>{msg.summary}</p>
                              </div>
                            )}

                            {!msg.chartOnly && msg.sql && (
                              <div className="sql-block">
                                <div className="sql-head">
                                  <span>SQL</span>
                                  <CopyButton text={msg.sql} />
                                </div>
                                <pre className="bubble-sql"><code>{msg.sql}</code></pre>
                              </div>
                            )}

                            {hasData && <ResultTable result={msg.result} />}

                            {renderChartBlock(msg, i)}

                            {!msg.chartOnly && msg.result?.rows?.length === 0 && (
                              <p className="table-empty">No results found.</p>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}

                {loading && <ThinkingBubble />}
                <div ref={bottomRef} />
              </div>
            </div>

            <footer className="chat-input-bar">
              <div className="input-wrap">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  placeholder="Ask your question in English..."
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={handleKeyDown}
                />
                <button className="send-btn" onClick={() => askQuestion()} disabled={loading || !question.trim()}>
                  Ask
                </button>
              </div>
              <p className="input-hint">Enter to send · Shift + Enter for a new line</p>
            </footer>
          </>
        )}
      </main>

      {/* RIGHT PANEL */}
      <aside className={`right-panel ${panelOpen ? "open" : ""}`}>
        <div className="panel-card">
          <div className="panel-title">🗄️ Database</div>
          <div className="panel-row"><span>Source</span><b>{dataSource === "uploaded_data" ? "Uploaded file" : "SQLite demo"}</b></div>
          <div className="panel-row"><span>Tables</span><b>{tableSchema.length}</b></div>
          <div className="status-pill"><span className="pulse-dot" /> Connected</div>

          {tableSchema.map((t) => (
            <div className="schema-table" key={t.table}>
              <div className="schema-table-name">{t.table}</div>
              <div className="chip-row">
                {t.columns.map((c) => (
                  <button className="chip" key={c} onClick={() => insertColumn(c)} title="Add to your question">
                    {c}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <p className="panel-hint">Tip: click a column to add it to your question.</p>
        </div>

        <div className="panel-card">
          <div className="panel-title">🕐 Recent Queries</div>
          {history.length === 0 && <p className="panel-empty">No queries yet.</p>}
          {history.map((h, i) => (
            <button className="history-item" key={i} onClick={() => askQuestion(h.question)}>
              <div className="history-q">{h.question}</div>
              <div className="history-t">{h.time}</div>
            </button>
          ))}
        </div>

        <div className="panel-card">
          <div className="panel-title">💡 Try these</div>
          {suggestions.map((s) => (
            <button className="example-item" key={s.text} onClick={() => askQuestion(s.text)}>
              {s.text}
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}

/* ---------- App: decides between the login screen and the chat ---------- */

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("auth_token"));
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("auth_user") || "null");
    } catch {
      return null;
    }
  });

  // The login screen also uses the saved theme
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", localStorage.getItem("theme") || "dark");
  }, []);

  const handleAuth = (newToken, newUser) => {
    localStorage.setItem("auth_token", newToken);
    localStorage.setItem("auth_user", JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_user");
    setToken(null);
    setUser(null);
  };

  // Called by the profile page when the name, avatar or stats change
  const handleUserUpdate = (updatedUser) => {
    setUser(updatedUser);
    localStorage.setItem("auth_user", JSON.stringify(updatedUser));
  };

  // On page load, check that the saved login is still valid and refresh the user details
  useEffect(() => {
    if (!token) return;
    fetch(`${API}/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => {
        if (res.status === 401) {
          handleLogout();
          return;
        }
        const data = await res.json();
        if (data.user) {
          handleUserUpdate(data.user);
        }
      })
      .catch(() => {
        // server not reachable: keep the saved login, the chat will show a message
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!token || !user) {
    return <AuthPage onAuth={handleAuth} />;
  }

  return (
    <ChatApp
      key={user.id}
      token={token}
      user={user}
      onLogout={handleLogout}
      onUserUpdate={handleUserUpdate}
    />
  );
}

export default App;