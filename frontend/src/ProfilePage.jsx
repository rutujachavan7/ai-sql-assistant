import { useState, useEffect } from "react";
import "./ProfilePage.css";

const FALLBACK_AVATARS = ["🦊", "🐼", "🐯", "🦄", "🐙", "🦉", "🐬", "🐸"];

// The server saves dates in UTC like "2026-10-14 10:22:05"
const formatDate = (value, withTime = false) => {
  if (!value) return "—";
  const date = new Date(value.replace(" ", "T") + "Z");
  if (Number.isNaN(date.getTime())) return value;
  return withTime
    ? date.toLocaleString("en-IN", {
        day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
      })
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

function ProfilePage({ user, authFetch, onUserUpdate, onLogout }) {
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState(user.avatar);
  const [avatars, setAvatars] = useState(FALLBACK_AVATARS);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { type: "ok" or "error", text }

  // When the page opens, load fresh stats and the list of avatars
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await authFetch("/me");
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled) return;
        if (data.avatars) setAvatars(data.avatars);
        if (data.user) onUserUpdate(data.user);
      } catch {
        // server not reachable: keep showing what we already have
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changed = name.trim() !== user.name || avatar !== user.avatar;

  const handleSave = async (e) => {
    e.preventDefault();
    if (!changed || saving) return;

    setSaving(true);
    setMessage(null);

    try {
      const response = await authFetch("/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), avatar }),
      });

      if (response.status === 401) return;

      const data = await response.json();

      if (!response.ok || data.error) {
        setMessage({ type: "error", text: data.error || "Could not save your changes." });
        return;
      }

      onUserUpdate(data.user);
      setName(data.user.name);
      setAvatar(data.user.avatar);
      setMessage({ type: "ok", text: "Profile updated ✓" });
    } catch {
      setMessage({ type: "error", text: "Could not reach the server. Is Flask running?" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="profile-page">
      <div className="profile-inner">
        <div className="profile-hero">
          <div className="profile-avatar">{avatar}</div>
          <div className="profile-hero-text">
            <h2>{user.name}</h2>
            <p>{user.email}</p>
            <p className="profile-meta">Member since {formatDate(user.created_at)}</p>
            <p className="profile-meta">Last login {formatDate(user.last_login, true)}</p>
          </div>
        </div>

        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-icon">💬</div>
            <div className="stat-value">{user.questions_asked ?? 0}</div>
            <div className="stat-label">Questions asked</div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">📤</div>
            <div className="stat-value">{user.files_uploaded ?? 0}</div>
            <div className="stat-label">Files uploaded</div>
          </div>
        </div>

        <form className="profile-card" onSubmit={handleSave}>
          <h3>Edit profile</h3>

          <label className="pf-field">
            <span>Full name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              required
            />
          </label>

          <label className="pf-field">
            <span>Email</span>
            <input type="email" value={user.email} disabled />
          </label>

          <div className="pf-field">
            <span>Choose your avatar</span>
            <div className="avatar-grid">
              {avatars.map((a) => (
                <button
                  type="button"
                  key={a}
                  className={`avatar-option ${avatar === a ? "avatar-option-active" : ""}`}
                  onClick={() => setAvatar(a)}
                  aria-label={`Choose avatar ${a}`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>

          {message && <div className={`pf-message pf-message-${message.type}`}>{message.text}</div>}

          <button className="pf-save" type="submit" disabled={!changed || saving}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </form>

        <div className="profile-card">
          <h3>Account</h3>
          <p className="pf-note">You are signed in as {user.email}.</p>
          <button className="logout-btn" onClick={onLogout}>Log out</button>
        </div>
      </div>
    </div>
  );
}

export default ProfilePage;