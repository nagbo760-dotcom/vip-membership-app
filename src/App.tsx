
import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from './lib/supabase'
import {
  Crown,
  MessageCircle,
  Bell,
  LogOut,
  ShieldCheck,
  Send,
  Users,
  CheckCircle,
  XCircle
} from 'lucide-react'

type Profile = {
  id: string
  full_name: string
  age: number | null
  city: string
  phone: string
  username: string
  role: string
  membership_tier: string
  membership_status: string
}

type Msg = {
  id: string
  sender_id: string
  receiver_id: string
  body: string
  created_at: string
  read_at: string | null
}

const tiers = [
  {
    name: 'Silver',
    price: 'Entry membership',
    desc: 'Access to the VIP community'
  },
  {
    name: 'Gold',
    price: 'Enhanced membership',
    desc: 'Priority community access'
  },
  {
    name: 'Diamond',
    price: 'Premium membership',
    desc: 'Top-tier member experience'
  }
]

export default function App() {
  const [page, setPage] = useState<'welcome' | 'auth' | 'dashboard'>('welcome')
  const [mode, setMode] = useState<'signup' | 'login'>('signup')

  const [form, setForm] = useState({
    full_name: '',
    age: '',
    city: '',
    email: '',
    phone: '',
    username: '',
    password: '',
    confirm: '',
    tier: 'Silver'
  })

  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [messages, setMessages] = useState<Msg[]>([])
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const [members, setMembers] = useState<Profile[]>([])
  const [tab, setTab] = useState('overview')
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)

  const admin = profile?.role === 'admin'

  const update = (k: string, v: string) => {
    setForm(f => ({ ...f, [k]: v }))
  }

  // Restore the signed-in session
  useEffect(() => {
    if (!supabase) return

    const client = supabase

    client.auth.getSession().then(({ data }) => {
      if (data.session) {
        setUser(data.session.user)
        setPage('dashboard')
      }
    })

    const {
      data: { subscription }
    } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)

      if (session) {
        setPage('dashboard')
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // Load the user's profile after login
  useEffect(() => {
    if (user && supabase) {
      loadProfile()
    }
  }, [user])

  async function loadProfile() {
    if (!supabase || !user) return

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()

    if (error) {
      setNotice(error.message)
      return
    }

    if (data) {
      const currentProfile = data as Profile

      setProfile(currentProfile)

      if (currentProfile.role === 'admin') {
        setSelected('')
        await loadMembers()
      } else {
        setSelected(currentProfile.id)
        await loadMessages(currentProfile.id)
      }
    }
  }

  async function loadMembers() {
    if (!supabase) return

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      setNotice(error.message)
      return
    }

    setMembers((data || []) as Profile[])
  }

  async function loadMessages(id: string) {
    if (!supabase || !id) {
      setMessages([])
      return
    }

    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .or(`sender_id.eq.${id},receiver_id.eq.${id}`)
      .order('created_at', { ascending: true })

    if (error) {
      setNotice(error.message)
      return
    }

    setMessages((data || []) as Msg[])
  }

  // Listen for new messages in real time
  useEffect(() => {
    if (!supabase || !user) return

    const client = supabase

    const channel = client
      .channel('vip-live')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages'
        },
        () => {
          if (profile) {
            if (admin && selected) {
              loadMessages(selected)
            } else if (!admin) {
              loadMessages(profile.id)
            }
          }

          if (admin) {
            loadMembers()
          }
        }
      )
      .subscribe()

    return () => {
      client.removeChannel(channel)
    }
  }, [user, profile?.id, selected, admin])

  async function submitAuth(e: FormEvent) {
    e.preventDefault()

    if (!supabase) {
      setNotice('Connect your Supabase project first. Follow SETUP.md.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      if (mode === 'signup') {
        if (form.password !== form.confirm) {
          throw new Error('Passwords do not match.')
        }

        const { data, error } = await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: {
            data: {
              full_name: form.full_name
            }
          }
        })

        if (error) throw error

        if (data.user) {
          const { error: profileError } = await supabase
            .from('profiles')
            .insert({
              id: data.user.id,
              full_name: form.full_name,
              age: form.age ? Number(form.age) : null,
              city: form.city,
              phone: form.phone,
              username: form.username,
              membership_tier: form.tier,
              membership_status: 'pending',
              role: 'member'
            })

          if (profileError) throw profileError
        }

        setNotice(
          'Registration submitted. Verify your email, then wait for admin approval.'
        )

        setMode('login')
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: form.email,
          password: form.password
        })

        if (error) throw error

        setUser(data.user)
        setPage('dashboard')
      }
    } catch (err: any) {
      setNotice(err.message || 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault()

    if (!supabase || !profile || !draft.trim()) return

    const recipient = admin
      ? selected
      : members.find(member => member.role === 'admin')?.id

    if (!recipient) {
      setNotice('Admin account is not configured yet.')
      return
    }

    const { error } = await supabase.from('messages').insert({
      sender_id: profile.id,
      receiver_id: recipient,
      body: draft.trim()
    })

    if (error) {
      setNotice(error.message)
    } else {
      setDraft('')
      await loadMessages(admin ? selected : profile.id)
    }
  }

  async function setMemberStatus(id: string, status: string) {
    if (!supabase) return

    const { error } = await supabase
      .from('profiles')
      .update({ membership_status: status })
      .eq('id', id)

    if (error) {
      setNotice(error.message)
    } else {
      setNotice('Member status updated.')
      await loadMembers()
    }
  }

  async function setTier(id: string, tier: string) {
    if (!supabase) return

    const { error } = await supabase
      .from('profiles')
      .update({ membership_tier: tier })
      .eq('id', id)

    if (error) {
      setNotice(error.message)
    } else {
      setNotice('Membership tier updated.')
      await loadMembers()
    }
  }

  async function logout() {
    if (supabase) {
      await supabase.auth.signOut()
    }

    setUser(null)
    setProfile(null)
    setMessages([])
    setMembers([])
    setNotice('')
    setPage('welcome')
    setTab('overview')
  }

  // WELCOME PAGE
  if (page === 'welcome') {
    return (
      <main className="welcome">
        <div className="brand">
          <div className="brand-icon">
            <Crown />
          </div>
          <span>VIP <b>MEMBERSHIP</b></span>
        </div>

        <div className="hero">
          <p className="eyebrow">PRIVATE CLASS COMMUNITY</p>

          <h1>
            Welcome to
            <br />
            <em>VIP Membership</em>
          </h1>

          <p className="sub">
            A private space to connect, learn and communicate directly with
            the management team.
          </p>

          <button
            className="gold-btn"
            onClick={() => {
              setPage('auth')
              setMode('signup')
              setNotice('')
            }}
          >
            NEXT <span>→</span>
          </button>

          <p className="muted">
            Already registered?{' '}
            <button
              className="text-btn"
              onClick={() => {
                setPage('auth')
                setMode('login')
                setNotice('')
              }}
            >
              Log in
            </button>
          </p>
        </div>

        <footer>
          SECURE MEMBERS AREA · MEMBERSHIP BY APPROVAL
        </footer>
      </main>
    )
  }

  // REGISTRATION AND LOGIN PAGE
  if (page === 'auth') {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <div className="brand">
            <div className="brand-icon">
              <Crown />
            </div>
            <span>VIP <b>MEMBERSHIP</b></span>
          </div>

          <h2>
            {mode === 'signup' ? 'Create your account' : 'Welcome back'}
          </h2>

          <p className="muted">
            Your private membership starts here.
          </p>

          <div className="switch">
            <button
              className={mode === 'signup' ? 'active' : ''}
              onClick={() => {
                setMode('signup')
                setNotice('')
              }}
            >
              Register
            </button>

            <button
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login')
                setNotice('')
              }}
            >
              Login
            </button>
          </div>

          <form onSubmit={submitAuth} className="form">
            {mode === 'signup' && (
              <>
                <input
                  required
                  placeholder="Full name"
                  value={form.full_name}
                  onChange={e => update('full_name', e.target.value)}
                />

                <div className="two">
                  <input
                    type="number"
                    min="1"
                    placeholder="Age"
                    value={form.age}
                    onChange={e => update('age', e.target.value)}
                  />

                  <input
                    required
                    placeholder="City / Town"
                    value={form.city}
                    onChange={e => update('city', e.target.value)}
                  />
                </div>
              </>
            )}

            <input
              required
              type="email"
              placeholder="Email address"
              value={form.email}
              onChange={e => update('email', e.target.value)}
            />

            {mode === 'signup' && (
              <>
                <input
                  required
                  placeholder="Phone number"
                  value={form.phone}
                  onChange={e => update('phone', e.target.value)}
                />

                <input
                  required
                  placeholder="Choose username"
                  value={form.username}
                  onChange={e => update('username', e.target.value)}
                />

                <label className="field-label">
                  Choose membership
                </label>

                <div className="tiers">
                  {tiers.map(tier => (
                    <button
                      type="button"
                      key={tier.name}
                      className={
                        form.tier === tier.name
                          ? 'tier selected'
                          : 'tier'
                      }
                      onClick={() => update('tier', tier.name)}
                    >
                      <b>{tier.name}</b>
                      <small>{tier.desc}</small>
                    </button>
                  ))}
                </div>
              </>
            )}

            <input
              required
              type="password"
              minLength={8}
              placeholder="Password (at least 8 characters)"
              value={form.password}
              onChange={e => update('password', e.target.value)}
            />

            {mode === 'signup' && (
              <input
                required
                type="password"
                minLength={8}
                placeholder="Confirm password"
                value={form.confirm}
                onChange={e => update('confirm', e.target.value)}
              />
            )}

            <button disabled={busy} className="gold-btn">
              {busy
                ? 'PLEASE WAIT'
                : mode === 'signup'
                  ? 'CREATE ACCOUNT'
                  : 'LOG IN'}
              <span>→</span>
            </button>
          </form>

          {notice && <p className="notice">{notice}</p>}

          <button
            className="text-btn back"
            onClick={() => {
              setPage('welcome')
              setNotice('')
            }}
          >
            ← Back
          </button>
        </section>
      </main>
    )
  }

  // DASHBOARD
  if (!user) {
    return (
      <main className="welcome">
        <p>Please log in to continue.</p>
        <button
          className="gold-btn"
          onClick={() => setPage('auth')}
        >
          LOG IN
        </button>
      </main>
    )
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Crown />
          </div>
          <span>VIP <b>MEMBERSHIP</b></span>
        </div>

        <div className="top-right">
          <span className="status-dot"></span>
          {profile?.full_name || 'Member'}

          <button className="icon-btn" onClick={logout}>
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <p className="eyebrow">MENU</p>

          {(admin
            ? ['overview', 'members', 'messages', 'announcements']
            : ['overview', 'messages', 'announcements']
          ).map(item => (
            <button
              className={tab === item ? 'nav active' : 'nav'}
              onClick={() => {
                setTab(item)
                setNotice('')
                if (item === 'members' && admin) loadMembers()
                if (item === 'messages' && admin && selected) {
                  loadMessages(selected)
                }
                if (item === 'messages' && !admin && profile) {
                  loadMessages(profile.id)
                }
              }}
              key={item}
            >
              {item === 'messages' ? (
                <MessageCircle size={17} />
              ) : item === 'members' ? (
                <Users size={17} />
              ) : item === 'announcements' ? (
                <Bell size={17} />
              ) : (
                <ShieldCheck size={17} />
              )}

              {item}
            </button>
          ))}

          <div className="side-foot">
            PRIVATE MEMBER AREA
          </div>
        </aside>

        <section className="content">
          <div className="page-head">
            <div>
              <p className="eyebrow">
                {admin ? 'SUPER ADMIN' : 'MEMBER PORTAL'}
              </p>

              <h1>
                {tab === 'overview'
                  ? 'Dashboard'
                  : tab[0].toUpperCase() + tab.slice(1)}
              </h1>
            </div>

            <div className="member-pill">
              <span className="status-dot"></span>
              {profile?.membership_status || 'Loading'}
            </div>
          </div>

          {notice && <p className="notice">{notice}</p>}

          {tab === 'overview' && (
            <>
              <div className="welcome-panel">
                <div>
                  <p className="eyebrow">WELCOME BACK</p>

                  <h2>{profile?.full_name || 'Member'}</h2>

                  <p className="muted">
                    {admin
                      ? 'Manage your community from one secure place.'
                      : 'Your membership account and private messages are here.'}
                  </p>
                </div>

                <Crown size={54} />
              </div>

              <div className="stats">
                {(admin
                  ? [
                      ['Total members', String(members.filter(m => m.role !== 'admin').length)],
                      ['Pending approval', String(members.filter(m => m.role !== 'admin' && m.membership_status === 'pending').length)],
                      ['Approved', String(members.filter(m => m.role !== 'admin' && m.membership_status === 'approved').length)]
                    ]
                  : [
                      ['Membership', profile?.membership_tier || '—'],
                      ['Account status', profile?.membership_status || '—'],
                      ['Role', 'Member']
                    ]
                ).map(([label, value]) => (
                  <div className="stat" key={label}>
                    <small>{label}</small>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>

              <div className="panel">
                <h3>Membership details</h3>

                <p>
                  <span>Membership tier</span>
                  <b>{profile?.membership_tier || '—'}</b>
                </p>

                <p>
                  <span>Approval status</span>
                  <b>{profile?.membership_status || '—'}</b>
                </p>

                {profile?.membership_status === 'pending' && (
                  <p className="notice">
                    Your application is awaiting approval by the management
                    team. Chat access will be available after approval.
                  </p>
                )}

                {profile?.membership_status === 'rejected' && (
                  <p className="notice">
                    Your membership application has been rejected. Please
                    contact management for assistance.
                  </p>
                )}
              </div>
            </>
          )}

          {tab === 'members' && admin && (
            <div className="panel">
              <h3>Member applications</h3>

              {members.filter(member => member.role !== 'admin').length === 0 && (
                <p className="muted">No member applications yet.</p>
              )}

              {members
                .filter(member => member.role !== 'admin')
                .map(member => (
                  <div className="member-row" key={member.id}>
                    <div>
                      <b>{member.full_name}</b>

                      <small>
                        {member.username} · {member.city} · {member.membership_tier}
                      </small>

                      <small>{member.membership_status}</small>
                    </div>

                    <div className="actions">
                      <button
                        onClick={() => setMemberStatus(member.id, 'approved')}
                        title="Approve"
                      >
                        <CheckCircle />
                      </button>

                      <button
                        onClick={() => setMemberStatus(member.id, 'rejected')}
                        title="Reject"
                      >
                        <XCircle />
                      </button>

                      <select
                        value={member.membership_tier}
                        onChange={e => setTier(member.id, e.target.value)}
                      >
                        <option>Silver</option>
                        <option>Gold</option>
                        <option>Diamond</option>
                      </select>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {tab === 'messages' && (
            <div className="panel chat-panel">
              <div className="chat-title">
                <div>
                  <h3>Private chat</h3>

                  <small>
                    {admin
                      ? 'Select a member from the list below'
                      : 'Direct message to management'}
                  </small>
                </div>

                <MessageCircle />
              </div>

              {admin && (
                <select
                  className="recipient"
                  value={selected}
                  onChange={e => {
                    setSelected(e.target.value)
                    loadMessages(e.target.value)
                  }}
                >
                  <option value="">Choose a member</option>

                  {members
                    .filter(member => member.role !== 'admin')
                    .map(member => (
                      <option value={member.id} key={member.id}>
                        {member.full_name} — {member.membership_status}
                      </option>
                    ))}
                </select>
              )}

              <div className="chat-log">
                {messages.map(message => (
                  <div
                    className={
                      message.sender_id === profile?.id
                        ? 'bubble mine'
                        : 'bubble'
                    }
                    key={message.id}
                  >
                    <p>{message.body}</p>

                    <small>
                      {new Date(message.created_at).toLocaleString()}
                    </small>
                  </div>
                ))}
              </div>

              {!admin && profile?.membership_status !== 'approved' ? (
                <p className="notice">
                  Messaging unlocks after your membership is approved.
                </p>
              ) : admin && !selected ? (
                <p className="notice">
                  Select a member to start a conversation.
                </p>
              ) : (
                <form className="send-row" onSubmit={sendMessage}>
                  <input
                    placeholder="Write a message..."
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                  />

                  <button className="send-btn" type="submit">
                    <Send size={18} />
                  </button>
                </form>
              )}
            </div>
          )}

          {tab === 'announcements' && (
            <div className="panel">
              <h3>Announcements</h3>

              <p className="muted">
                Management announcements will appear here when enabled.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
