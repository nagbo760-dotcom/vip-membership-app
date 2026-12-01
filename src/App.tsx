```tsx
import { useEffect, useState, type FormEvent, type ChangeEvent } from 'react'
import { supabase } from './lib/supabase'
import { Crown, MessageCircle, Bell, LogOut, ShieldCheck, Send, Users, CheckCircle, XCircle, Paperclip, UserCircle } from 'lucide-react'

type Profile = { id: string; full_name: string; age: number | null; city: string; phone: string; username: string; role: string; membership_tier: string; membership_status: string; avatar_path?: string | null; avatar_url?: string }
type Msg = { id: string; sender_id: string; receiver_id: string; body: string; created_at: string; read_at: string | null; attachment_path?: string | null; attachment_type?: string | null; attachment_name?: string | null; attachment_url?: string | null; sender_avatar_url?: string | null }
type Management = { id: string; full_name: string; avatar_path: string | null }

const BUCKET = 'vip-chat-media'
const tiers = [
  { name: 'Silver', desc: 'Access to the VIP community' },
  { name: 'Gold', desc: 'Priority community access' },
  { name: 'Diamond', desc: 'Top-tier member experience' }
]

export default function App() {
  const [page, setPage] = useState<'welcome' | 'auth' | 'dashboard'>('welcome')
  const [mode, setMode] = useState<'signup' | 'login'>('signup')
  const [form, setForm] = useState({ full_name: '', age: '', city: '', email: '', phone: '', username: '', password: '', confirm: '', tier: 'Silver' })
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState('')
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [management, setManagement] = useState<Management | null>(null)
  const [profileUrl, setProfileUrl] = useState('')
  const [messages, setMessages] = useState<Msg[]>([])
  const [draft, setDraft] = useState('')
  const [mediaFile, setMediaFile] = useState<File | null>(null)
  const [notice, setNotice] = useState('')
  const [members, setMembers] = useState<Profile[]>([])
  const [tab, setTab] = useState('overview')
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)

  const admin = profile?.role === 'admin'
  const update = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  async function signedUrl(path?: string | null) {
    if (!supabase || !path) return ''
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)
    return data?.signedUrl || ''
  }

  function chooseAvatar(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setNotice('Please choose an image for your profile picture.')
      e.target.value = ''
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setNotice('Profile pictures must be 5 MB or smaller.')
      e.target.value = ''
      return
    }

    setAvatarFile(file)
    setAvatarPreview(URL.createObjectURL(file))
    setNotice('')
  }

  useEffect(() => {
    if (!supabase) return

    const client = supabase

    client.auth.getSession().then(({ data }) => {
      if (data.session) {
        setUser(data.session.user)
        setPage('dashboard')
      }
    })

    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)

      if (session) {
        setPage('dashboard')
      } else {
        setProfile(null)
        setManagement(null)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (user && supabase) void loadProfile()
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

    if (!data) {
      setNotice('Your profile is not ready. Please contact management.')
      return
    }

    const p = data as Profile
    setProfile(p)
    setProfileUrl(await signedUrl(p.avatar_path))

    if (p.role === 'admin') {
      setManagement(null)
      setSelected('')
      await loadMembers()
    } else {
      const { data: managers, error: managerError } = await supabase.rpc('get_management_profile')

      if (managerError) {
        setNotice(`Management profile: ${managerError.message}`)
      } else {
        const row = Array.isArray(managers) ? managers[0] : managers

        if (row) {
          setManagement(row as Management)

          if (p.membership_status === 'approved') {
            await loadMessages(p.id, row as Management)
          }
        } else {
          setNotice('Management account is not available yet. Please contact support.')
        }
      }

      setSelected('')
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

    const rows = (data || []) as Profile[]

    const withAvatars = await Promise.all(
      rows.map(async member => ({
        ...member,
        avatar_url: await signedUrl(member.avatar_path)
      }))
    )

    setMembers(withAvatars)
  }

  async function loadMessages(memberId: string, managementOverride?: Management | null) {
    if (!supabase || !memberId) {
      setMessages([])
      return
    }

    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .or(`sender_id.eq.${memberId},receiver_id.eq.${memberId}`)
      .order('created_at', { ascending: true })

    if (error) {
      setNotice(error.message)
      return
    }

    const rows = (data || []) as Msg[]

    const hydrated = await Promise.all(
      rows.map(async m => {
        const path = m.attachment_path ? await signedUrl(m.attachment_path) : ''
        let senderAvatar = ''

        if (admin && m.sender_id === profile?.id) {
          senderAvatar = profileUrl
        } else if (admin) {
          senderAvatar = await signedUrl(members.find(x => x.id === m.sender_id)?.avatar_path)
        } else if (m.sender_id === memberId) {
          senderAvatar = profileUrl
        } else {
          senderAvatar = await signedUrl((managementOverride || management)?.avatar_path)
        }

        return {
          ...m,
          attachment_url: path,
          sender_avatar_url: senderAvatar
        }
      })
    )

    setMessages(hydrated)
  }

  useEffect(() => {
    if (!supabase || !user || !profile) return

    const client = supabase

    const channel = client
      .channel(`vip-live-${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => {
          if (admin && selected) void loadMessages(selected)
          else if (!admin && profile.membership_status === 'approved') {
            void loadMessages(profile.id)
          }

          if (admin) void loadMembers()
        }
      )
      .subscribe()

    return () => {
      void client.removeChannel(channel)
    }
  }, [user, profile?.id, selected, admin, management?.id, members.length])

  async function submitAuth(e: FormEvent) {
    e.preventDefault()

    if (!supabase) {
      setNotice('Connect your Supabase project first.')
      return
    }

    if (mode === 'signup' && !avatarFile) {
      setNotice('A profile picture is compulsory. Please upload one to continue.')
      return
    }

    if (mode === 'signup' && form.password !== form.confirm) {
      setNotice('Passwords do not match.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: {
            data: { full_name: form.full_name }
          }
        })

        if (error) throw error
        if (!data.user) throw new Error('Registration could not be completed.')

        const ext = avatarFile!.name
          .split('.')
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, '') || 'jpg'

        const path = `${data.user.id}/avatar-${Date.now()}.${ext}`

        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(path, avatarFile!, {
            upsert: false,
            contentType: avatarFile!.type
          })

        if (uploadError) throw uploadError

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
            role: 'member',
            avatar_path: path
          })

        if (profileError) throw profileError

        setNotice('Registration submitted. Your profile picture is saved. Please log in and wait for management approval.')
        setMode('login')
        setAvatarFile(null)
        setAvatarPreview('')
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

  async function updateProfilePhoto(file?: File) {
    if (!supabase || !profile || !file) return

    if (!file.type.startsWith('image/')) {
      setNotice('Please choose an image file.')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setNotice('Profile pictures must be 5 MB or smaller.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      const ext = file.name
        .split('.')
        .pop()
        ?.toLowerCase()
        .replace(/[^a-z0-9]/g, '') || 'jpg'

      const path = `${profile.id}/avatar-${Date.now()}.${ext}`

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, {
          contentType: file.type,
          upsert: false
        })

      if (uploadError) throw uploadError

      const { error: updateError } = await supabase.rpc(
        'set_my_avatar_path',
        { p_path: path }
      )

      if (updateError) throw updateError

      const nextProfile = { ...profile, avatar_path: path }

      setProfile(nextProfile)
      setProfileUrl(await signedUrl(path))

      if (admin) await loadMembers()

      setNotice('Profile picture updated.')
    } catch (err: any) {
      setNotice(err.message || 'Profile picture could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault()

    if (!supabase || !profile || (!draft.trim() && !mediaFile)) return

    if (mediaFile && mediaFile.size > 50 * 1024 * 1024) {
      setNotice('Photos and videos must be 50 MB or smaller.')
      return
    }

    const recipient = admin ? selected : management?.id

    if (!recipient) {
      setNotice('Management account is not configured. Ask the administrator to check the management profile setup.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      let attachmentPath: string | null = null

      if (mediaFile) {
        if (!mediaFile.type.startsWith('image/') && !mediaFile.type.startsWith('video/')) {
          throw new Error('Only photos and videos are supported.')
        }

        const ext = mediaFile.name
          .split('.')
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, '') || 'file'

        attachmentPath = `${profile.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`

        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(attachmentPath, mediaFile, {
            contentType: mediaFile.type,
            upsert: false
          })

        if (uploadError) throw uploadError
      }

      const { error } = await supabase
        .from('messages')
        .insert({
          sender_id: profile.id,
          receiver_id: recipient,
          body: draft.trim(),
          attachment_path: attachmentPath,
          attachment_type: mediaFile?.type.startsWith('video/')
            ? 'video'
            : mediaFile
              ? 'image'
              : null,
          attachment_name: mediaFile?.name || null
        })

      if (error) throw error

      setDraft('')
      setMediaFile(null)

      const picker = document.getElementById('chat-media') as HTMLInputElement | null
      if (picker) picker.value = ''

      await loadMessages(admin ? selected : profile.id)
    } catch (err: any) {
      setNotice(err.message || 'Message could not be sent.')
    } finally {
      setBusy(false)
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
    if (supabase) await supabase.auth.signOut()

    setUser(null)
    setProfile(null)
    setManagement(null)
    setProfileUrl('')
    setMessages([])
    setMembers([])
    setNotice('')
    setPage('welcome')
    setTab('overview')
  }

  if (page === 'welcome') {
    return (
      <main className="welcome">
        <div className="brand">
          <div className="brand-icon"><Crown /></div>
          <span>VIP <b>MEMBERSHIP</b></span>
        </div>

        <div className="hero">
          <p className="eyebrow">PRIVATE CLASS COMMUNITY</p>
          <h1>Welcome to<br /><em>VIP Membership</em></h1>
          <p className="sub">
            A private space to connect, learn and communicate directly with the management team.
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

        <footer>SECURE MEMBERS AREA · MEMBERSHIP BY APPROVAL</footer>
      </main>
    )
  }

  if (page === 'auth') {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <div className="brand">
            <div className="brand-icon"><Crown /></div>
            <span>VIP <b>MEMBERSHIP</b></span>
          </div>

          <h2>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
          <p className="muted">Your private membership starts here.</p>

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
                <label className="field-label">
                  Profile picture <b>(Required)</b>
                </label>

                <label className="avatar-upload">
                  {avatarPreview
                    ? <img src={avatarPreview} alt="Profile preview" />
                    : <UserCircle size={42} />}

                  <span>
                    {avatarFile
                      ? 'Change profile picture'
                      : 'Tap to upload your profile picture'}
                  </span>

                  <input
                    type="file"
                    accept="image/*"
                    required
                    onChange={chooseAvatar}
                  />
                </label>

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

                <label className="field-label">Choose membership</label>

                <div className="tiers">
                  {tiers.map(t => (
                    <button
                      type="button"
                      key={t.name}
                      className={form.tier === t.name ? 'tier selected' : 'tier'}
                      onClick={() => update('tier', t.name)}
                    >
                      <b>{t.name}</b>
                      <small>{t.desc}</small>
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
                ? 'PLEASE WAIT