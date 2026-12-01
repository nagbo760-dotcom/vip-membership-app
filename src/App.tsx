
import { useEffect, useState, type FormEvent, type ChangeEvent } from 'react'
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
  XCircle,
  Paperclip,
  UserCircle,
  ArrowLeft,
  Eye,
  X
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
  avatar_path?: string | null
  avatar_url?: string
  last_seen_at?: string | null
}

type MemberDetails = {
  id: string
  full_name: string
  email: string
  age: number | null
  city: string
  phone: string
  username: string
  membership_tier: string
  membership_status: string
  avatar_path: string | null
  avatar_url?: string
}

type Msg = {
  id: string
  sender_id: string
  receiver_id: string
  body: string
  created_at: string
  read_at: string | null
  attachment_path?: string | null
  attachment_type?: string | null
  attachment_name?: string | null
  attachment_url?: string | null
  sender_avatar_url?: string | null
}

type Management = {
  id: string
  full_name: string
  avatar_path: string | null
}

const BUCKET = 'vip-chat-media'

const tiers = [
  { name: 'Silver', price: '$500', desc: 'Access to the VIP community' },
  { name: 'Gold', price: '$1,000', desc: 'Priority community access' },
  { name: 'Diamond', price: '$2,000', desc: 'Top-tier member experience' }
]

export default function App() {
  const [page, setPage] = useState<
    'welcome' | 'auth' | 'dashboard' | 'forgot' | 'reset'
  >('welcome')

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
  const [onlineIds, setOnlineIds] = useState<string[]>([])

  const [memberDetails, setMemberDetails] = useState<MemberDetails | null>(null)
  const [detailsLoading, setDetailsLoading] = useState(false)

  const admin = profile?.role === 'admin'
  const selectedMember = members.find(m => m.id === selected)

  const update = (k: string, v: string) => {
    setForm(f => ({ ...f, [k]: v }))
  }

  function getTierPrice(tier: string) {
    return tiers.find(t => t.name === tier)?.price || ''
  }

  function formatLastSeen(value?: string | null) {
    if (!value) return 'Last seen unavailable'

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return 'Last seen unavailable'

    const now = new Date()
    const sameDay = date.toDateString() === now.toDateString()

    if (sameDay) {
      return `Last seen today at ${date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      })}`
    }

    return `Last seen ${date.toLocaleDateString([], {
      day: 'numeric',
      month: 'short'
    })} at ${date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    })}`
  }

  async function signedUrl(path?: string | null) {
    if (!supabase || !path) return ''

    const { data } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(path, 3600)

    return data?.signedUrl || ''
  }

  async function openMemberDetails(member: Profile) {
    if (!supabase || !admin) return

    setDetailsLoading(true)
    setMemberDetails(null)
    setNotice('')

    try {
      const { data, error } = await supabase.rpc(
        'get_member_details',
        { p_member_id: member.id }
      )

      if (error) throw error
      if (!data) throw new Error('Member information could not be found.')

      const details = data as MemberDetails
      details.avatar_url = await signedUrl(details.avatar_path)
      setMemberDetails(details)
    } catch (err: any) {
      setNotice(err.message || 'Could not load member information.')
    } finally {
      setDetailsLoading(false)
    }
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
    let recoveryInProgress = false

    const {
      data: { subscription }
    } = client.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)

      if (event === 'PASSWORD_RECOVERY') {
        recoveryInProgress = true
        setPage('reset')
        setNotice('Enter your new password below.')
        return
      }

      if (session) {
        if (!recoveryInProgress) setPage('dashboard')
      } else {
        setProfile(null)
        setManagement(null)
        setOnlineIds([])
      }
    })

    client.auth.getSession().then(({ data }) => {
      if (data.session && !recoveryInProgress) {
        setUser(data.session.user)
        setPage('dashboard')
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (user && supabase) void loadProfile()
  }, [user])

  useEffect(() => {
    if (!supabase || !profile?.id) return

    const client = supabase

    const channel = client.channel('vip-members-presence', {
      config: {
        presence: {
          key: profile.id
        }
      }
    })

    channel
      .on('presence', { event: 'sync' }, () => {
        setOnlineIds(Object.keys(channel.presenceState()))
      })
      .subscribe(async status => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ user_id: profile.id })
          await client.rpc('update_my_last_seen')
          setOnlineIds(Object.keys(channel.presenceState()))
        }
      })

    const heartbeat = window.setInterval(() => {
      void client.rpc('update_my_last_seen')
    }, 60000)

    return () => {
      window.clearInterval(heartbeat)
      void client.removeChannel(channel)
    }
  }, [profile?.id])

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
      const { data: managers, error: managerError } =
        await supabase.rpc('get_management_profile')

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

  async function loadMessages(
    memberId: string,
    managementOverride?: Management | null
  ) {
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
        const path = m.attachment_path
          ? await signedUrl(m.attachment_path)
          : ''

        let senderAvatar = ''

        if (admin && m.sender_id === profile?.id) {
          senderAvatar = profileUrl
        } else if (admin) {
          senderAvatar = await signedUrl(
            members.find(x => x.id === m.sender_id)?.avatar_path
          )
        } else if (m.sender_id === memberId) {
          senderAvatar = profileUrl
        } else {
          senderAvatar = await signedUrl(
            (managementOverride || management)?.avatar_path
          )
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
        {
          event: '*',
          schema: 'public',
          table: 'messages'
        },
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

  async function sendPasswordReset(e: FormEvent) {
    e.preventDefault()

    if (!supabase) {
      setNotice('Supabase is not connected.')
      return
    }

    if (!form.email.trim()) {
      setNotice('Please enter your registered email address.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        form.email.trim(),
        { redirectTo: window.location.origin }
      )

      if (error) throw error

      setNotice(
        'If an account exists with that email, password reset instructions have been sent. Check your inbox and spam folder.'
      )
    } catch (err: any) {
      setNotice(err.message || 'Could not send password reset email.')
    } finally {
      setBusy(false)
    }
  }

  async function updatePassword(e: FormEvent) {
    e.preventDefault()

    if (!supabase) {
      setNotice('Supabase is not connected.')
      return
    }

    if (form.password.length < 8) {
      setNotice('Your new password must contain at least 8 characters.')
      return
    }

    if (form.password !== form.confirm) {
      setNotice('Passwords do not match.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      const { error } = await supabase.auth.updateUser({
        password: form.password
      })

      if (error) throw error

      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError

      setUser(null)
      setProfile(null)
      setManagement(null)
      setForm(f => ({ ...f, password: '', confirm: '' }))
      setMode('login')
      setPage('auth')
      setNotice('Your password has been changed successfully. You can now log in with your new password.')
    } catch (err: any) {
      setNotice(err.message || 'Password could not be changed.')
    } finally {
      setBusy(false)
    }
  }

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

        const ext =
          avatarFile!.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'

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

        const selectedPrice = getTierPrice(form.tier)
        const requestMessage =
          `Hello, I have completed my registration and would like to get the ${form.tier} Membership (${selectedPrice}).`

        let adminMessageSent = false
        let messageError = ''

        const { data: managers, error: managerError } =
          await supabase.rpc('get_management_profile')

        if (managerError) {
          messageError = managerError.message
        } else {
          const manager = Array.isArray(managers) ? managers[0] : managers

          if (!manager?.id) {
            messageError = 'Management account is not available.'
          } else {
            const { error: sendError } = await supabase
              .from('messages')
              .insert({
                sender_id: data.user.id,
                receiver_id: manager.id,
                body: requestMessage
              })

            if (sendError) messageError = sendError.message
            else adminMessageSent = true
          }
        }

        setNotice(
          adminMessageSent
            ? `Registration successful! Your request for the ${form.tier} Membership (${selectedPrice}) has been sent to management. Please log in and wait for approval.`
            : `Registration successful! Your selected membership is ${form.tier} (${selectedPrice}). However, the automatic message to management could not be sent: ${messageError} Please log in and contact management.`
        )

        // Show the installation invitation after successful registration.
        window.dispatchEvent(new Event('vip-install-invite'))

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

        // Show the installation invitation after successful login.
        window.dispatchEvent(new Event('vip-install-invite'))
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
      const ext =
        file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'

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

  async function sendMembershipRequest() {
    if (!supabase || !profile || admin) return

    if (!management?.id) {
      setNotice('Management account is not available. Please contact support.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      const selectedPrice = getTierPrice(profile.membership_tier)

      const requestMessage =
        `Hello, I am an existing member and would like to confirm my request for the ${profile.membership_tier} Membership (${selectedPrice}). Please advise me on the next steps.`

      const { error } = await supabase.from('messages').insert({
        sender_id: profile.id,
        receiver_id: management.id,
        body: requestMessage
      })

      if (error) throw error

      setNotice(
        `Your request for the ${profile.membership_tier} Membership (${selectedPrice}) has been sent to management.`
      )
    } catch (err: any) {
      setNotice(`Your request could not be sent: ${err.message}. Please contact management.`)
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
      setNotice('Please select a conversation first.')
      return
    }

    setBusy(true)
    setNotice('')

    try {
      let attachmentPath: string | null = null

      if (mediaFile) {
        if (!mediaFile.type.startsWith('image/') &&
            !mediaFile.type.startsWith('video/')) {
          throw new Error('Only photos and videos are supported.')
        }

        const ext =
          mediaFile.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'file'

        attachmentPath = `${profile.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`

        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(attachmentPath, mediaFile, {
            contentType: mediaFile.type,
            upsert: false
          })

        if (uploadError) throw uploadError
      }

      const { error } = await supabase.from('messages').insert({
        sender_id: profile.id,
        receiver_id: recipient,
        body: draft.trim(),
        attachment_path: attachmentPath,
        attachment_type: mediaFile?.type.startsWith('video/')
          ? 'video'
          : mediaFile ? 'image' : null,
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
    if (supabase) {
      await supabase.rpc('update_my_last_seen')
      await supabase.auth.signOut()
    }

    setUser(null)
    setProfile(null)
    setManagement(null)
    setProfileUrl('')
    setMessages([])
    setMembers([])
    setOnlineIds([])
    setSelected('')
    setMemberDetails(null)
    setNotice('')
    setPage('welcome')
    setTab('overview')
  }

  function openConversation(member: Profile) {
    setSelected(member.id)
    setMessages([])
    setNotice('')
    void loadMessages(member.id)
  }

  if (page === 'welcome') {
    return (
      <main className="welcome">
        <div className="brand">
          <div className="brand-icon"><Crown /></div>
          <span>VIP <b>MEMBERSHIP</b></span>
        </div>

        <div className="hero">
          <h1>Welcome to<br /><em>VIP Membership</em></h1>
          <p className="sub">
            A private space to connect, learn and communicate directly with
            the management team.
          </p>

          <button className="gold-btn" onClick={() => {
            setPage('auth')
            setMode('signup')
            setNotice('')
          }}>
            NEXT <span>→</span>
          </button>

          <p className="muted">
            Already registered?{' '}
            <button className="text-btn" onClick={() => {
              setPage('auth')
              setMode('login')
              setNotice('')
            }}>
              Log in
            </button>
          </p>
        </div>

        <footer>SECURE MEMBERS AREA · MEMBERSHIP BY APPROVAL</footer>
      </main>
    )
  }

  if (page === 'forgot') {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <div className="brand">
            <div className="brand-icon"><Crown /></div>
            <span>VIP <b>MEMBERSHIP</b></span>
          </div>

          <h2>Forgot Password?</h2>
          <p className="muted">
            Enter the email address connected to your membership account.
            We will send you a password reset link.
          </p>

          <form className="form" onSubmit={sendPasswordReset}>
            <input required type="email" placeholder="Registered email address"
              value={form.email} onChange={e => update('email', e.target.value)} />

            <button disabled={busy} className="gold-btn">
              {busy ? 'SENDING...' : 'SEND RESET LINK'} <span>→</span>
            </button>
          </form>

          {notice && <p className="notice">{notice}</p>}

          <button className="text-btn back" onClick={() => {
            setPage('auth')
            setMode('login')
            setNotice('')
          }}>
            <ArrowLeft size={15} /> Back to Login
          </button>
        </section>
      </main>
    )
  }

  if (page === 'reset') {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <div className="brand">
            <div className="brand-icon"><Crown /></div>
            <span>VIP <b>MEMBERSHIP</b></span>
          </div>

          <h2>Set New Password</h2>
          <p className="muted">
            Create a new password for your VIP Membership account.
          </p>

          <form className="form" onSubmit={updatePassword}>
            <input required type="password" minLength={8}
              placeholder="New password (at least 8 characters)"
              value={form.password} onChange={e => update('password', e.target.value)} />

            <input required type="password" minLength={8}
              placeholder="Confirm new password"
              value={form.confirm} onChange={e => update('confirm', e.target.value)} />

            <button disabled={busy} className="gold-btn">
              {busy ? 'UPDATING...' : 'UPDATE PASSWORD'} <span>→</span>
            </button>
          </form>

          {notice && <p className="notice">{notice}</p>}
        </section>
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
            <button className={mode === 'signup' ? 'active' : ''} onClick={() => {
              setMode('signup')
              setNotice('')
            }}>Register</button>

            <button className={mode === 'login' ? 'active' : ''} onClick={() => {
              setMode('login')
              setNotice('')
            }}>Login</button>
          </div>

          <form onSubmit={submitAuth} className="form">
            {mode === 'signup' && (
              <>
                <label className="field-label">Profile picture <b>(Required)</b></label>

                <label className="avatar-upload">
                  {avatarPreview
                    ? <img src={avatarPreview} alt="Profile preview" />
                    : <UserCircle size={42} />}

                  <span>{avatarFile ? 'Change profile picture' : 'Tap to upload your profile picture'}</span>
                  <input type="file" accept="image/*" required onChange={chooseAvatar} />
                </label>

                <input required placeholder="Full name" value={form.full_name}
                  onChange={e => update('full_name', e.target.value)} />

                <div className="two">
                  <input type="number" min="1" placeholder="Age" value={form.age}
                    onChange={e => update('age', e.target.value)} />

                  <input required placeholder="City / Town" value={form.city}
                    onChange={e => update('city', e.target.value)} />
                </div>
              </>
            )}

            <input required type="email" placeholder="Email address" value={form.email}
              onChange={e => update('email', e.target.value)} />

            {mode === 'signup' && (
              <>
                <input required placeholder="Phone number" value={form.phone}
                  onChange={e => update('phone', e.target.value)} />

                <input required placeholder="Choose username" value={form.username}
                  onChange={e => update('username', e.target.value)} />

                <label className="field-label">Choose membership</label>

                <div className="tiers">
                  {tiers.map(t => (
                    <button type="button" key={t.name}
                      className={form.tier === t.name ? 'tier selected' : 'tier'}
                      onClick={() => update('tier', t.name)}>
                      <b>{t.name}</b>
                      <strong>{t.price}</strong>
                      <small>{t.desc}</small>
                    </button>
                  ))}
                </div>

                <p className="muted">
                  Select your preferred membership. After registration,
                  your selection and its price will be sent to management.
                </p>
              </>
            )}

            <input required type="password" minLength={8}
              placeholder="Password (at least 8 characters)" value={form.password}
              onChange={e => update('password', e.target.value)} />

            {mode === 'signup' && (
              <input required type="password" minLength={8}
                placeholder="Confirm password" value={form.confirm}
                onChange={e => update('confirm', e.target.value)} />
            )}

            {mode === 'login' && (
              <button type="button" className="text-btn"
                onClick={() => {
                  setPage('forgot')
                  setNotice('')
                }}>
                Forgot Password?
              </button>
            )}

            <button disabled={busy} className="gold-btn">
              {busy ? 'PLEASE WAIT' : mode === 'signup' ? 'CREATE ACCOUNT' : 'LOG IN'}
              <span>→</span>
            </button>
          </form>

          {notice && <p className="notice">{notice}</p>}

          <button className="text-btn back" onClick={() => {
            setPage('welcome')
            setNotice('')
          }}>← Back</button>
        </section>
      </main>
    )
  }

  if (!user) {
    return (
      <main className="welcome">
        <p>Please log in to continue.</p>
        <button className="gold-btn" onClick={() => setPage('auth')}>LOG IN</button>
      </main>
    )
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon"><Crown /></div>
          <span>VIP <b>MEMBERSHIP</b></span>
        </div>

        <div className="top-right">
          {profileUrl
            ? <img className="small-avatar" src={profileUrl} alt="Your profile" />
            : <span className="status-dot" />}
          {profile?.full_name || 'Member'}
          <button className="icon-btn" onClick={logout}><LogOut size={18} /></button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <p className="eyebrow">MENU</p>

          {(admin
            ? ['overview', 'members', 'messages', 'announcements']
            : ['overview', 'messages', 'announcements']
          ).map(item => (
            <button className={tab === item ? 'nav active' : 'nav'}
              onClick={() => {
                setTab(item)
                setNotice('')
                setMemberDetails(null)

                if (item === 'members' && admin) void loadMembers()
                if (item === 'messages' && admin) {
                  void loadMembers()
                  if (selected) void loadMessages(selected)
                }
                if (item === 'messages' && !admin &&
                    profile?.membership_status === 'approved') {
                  void loadMessages(profile.id)
                }
              }} key={item}>
              {item === 'messages' ? <MessageCircle size={17} />
                : item === 'members' ? <Users size={17} />
                : item === 'announcements' ? <Bell size={17} />
                : <ShieldCheck size={17} />}
              {item}
            </button>
          ))}

          <div className="side-foot">PRIVATE MEMBER AREA</div>
        </aside>

        <section className="content">
          <div className="page-head">
            <div>
              <p className="eyebrow">{admin ? 'SUPER ADMIN' : 'MEMBER PORTAL'}</p>
              <h1>{tab === 'overview' ? 'Dashboard' : tab[0].toUpperCase() + tab.slice(1)}</h1>
            </div>

            <div className="member-pill">
              <span className="status-dot" />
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

                <div className="profile-controls">
                  {profileUrl
                    ? <img className="profile-large" src={profileUrl} alt="Profile" />
                    : <Crown size={54} />}

                  <label className="change-photo">
                    Change photo
                    <input type="file" accept="image/*" onChange={e => {
                      void updateProfilePhoto(e.target.files?.[0])
                      e.target.value = ''
                    }} />
                  </label>
                </div>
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
                  <b>{profile?.membership_tier || '—'}{profile?.membership_tier ? ` (${getTierPrice(profile.membership_tier)})` : ''}</b>
                </p>
                <p>
                  <span>Approval status</span>
                  <b>{profile?.membership_status || '—'}</b>
                </p>

                {!admin && (
                  <div className="membership-request">
                    <p className="muted">
                      Need to notify management about your selected membership?
                      Send your request here without creating another account.
                    </p>
                    <button type="button" className="gold-btn"
                      disabled={busy || !management?.id}
                      onClick={() => void sendMembershipRequest()}>
                      {busy ? 'SENDING REQUEST...' : 'SEND MEMBERSHIP REQUEST'}
                      <span>→</span>
                    </button>
                  </div>
                )}

                {profile?.membership_status === 'pending' && (
                  <p className="notice">
                    Your application is awaiting approval. Chat access will be available after approval.
                  </p>
                )}

                {profile?.membership_status === 'rejected' && (
                  <p className="notice">
                    Your membership application has been rejected. Please contact management.
                  </p>
                )}
              </div>
            </>
          )}

          {tab === 'members' && admin && (
            <div className="panel">
              <h3>Member applications</h3>

              {members.filter(m => m.role !== 'admin').length === 0 &&
                <p className="muted">No member applications yet.</p>}

              {members.filter(m => m.role !== 'admin').map(member => (
                <div className="member-row" key={member.id}>
                  <div className="member-identity">
                    {member.avatar_path
                      ? <img className="member-avatar" src={member.avatar_url || ''} alt={`${member.full_name} profile`} />
                      : <UserCircle size={34} />}

                    <div>
                      <b>{member.full_name}</b>
                      <small>{member.username} · {member.city} · {member.membership_tier} ({getTierPrice(member.membership_tier)})</small>
                      <small>{member.membership_status}</small>
                    </div>
                  </div>

                  <div className="actions">
                    <button type="button" onClick={() => void openMemberDetails(member)}
                      title="View member details">
                      <Eye size={18} />
                    </button>

                    <button type="button" onClick={() => void setMemberStatus(member.id, 'approved')} title="Approve">
                      <CheckCircle />
                    </button>

                    <button type="button" onClick={() => void setMemberStatus(member.id, 'rejected')} title="Reject">
                      <XCircle />
                    </button>

                    <select value={member.membership_tier}
                      onChange={e => void setTier(member.id, e.target.value)}>
                      <option>Silver</option>
                      <option>Gold</option>
                      <option>Diamond</option>
                    </select>
                  </div>
                </div>
              ))}

              {detailsLoading && (
                <div className="member-details">
                  <p className="muted">Loading member information...</p>
                </div>
              )}

              {memberDetails && (
                <div className="member-details">
                  <div className="details-heading">
                    <h3>Member Information</h3>
                    <button type="button" className="details-close"
                      onClick={() => setMemberDetails(null)} title="Close details">
                      <X size={20} />
                    </button>
                  </div>

                  <div className="details-profile">
                    {memberDetails.avatar_url
                      ? <img src={memberDetails.avatar_url} alt={memberDetails.full_name} />
                      : <UserCircle size={55} />}
                    <div>
                      <b>{memberDetails.full_name}</b>
                      <small>{memberDetails.membership_tier} Membership</small>
                    </div>
                  </div>

                  <div className="details-grid">
                    <div>
                      <small>Email address</small>
                      <b>{memberDetails.email || 'Not available'}</b>
                    </div>
                    <div>
                      <small>Phone number</small>
                      <b>{memberDetails.phone || 'Not provided'}</b>
                    </div>
                    <div>
                      <small>Age</small>
                      <b>{memberDetails.age ?? 'Not provided'}</b>
                    </div>
                    <div>
                      <small>City / Town</small>
                      <b>{memberDetails.city || 'Not provided'}</b>
                    </div>
                    <div>
                      <small>Username</small>
                      <b>{memberDetails.username || 'Not provided'}</b>
                    </div>
                    <div>
                      <small>Membership tier</small>
                      <b>{memberDetails.membership_tier} ({getTierPrice(memberDetails.membership_tier)})</b>
                    </div>
                    <div>
                      <small>Approval status</small>
                      <b>{memberDetails.membership_status}</b>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'messages' && (
            <div className="panel chat-panel">
              {admin && !selected ? (
                <>
                  <div className="chat-title">
                    <div>
                      <h3>Member contacts</h3>
                      <small>Choose a member to open a private conversation</small>
                    </div>
                    <MessageCircle />
                  </div>

                  <div className="vip-contact-list">
                    {members.filter(m => m.role !== 'admin').length === 0 && (
                      <p className="muted">No member accounts found.</p>
                    )}

                    {members.filter(m => m.role !== 'admin').map(member => {
                      const isOnline = onlineIds.includes(member.id)

                      return (
                        <button type="button" className="vip-contact"
                          key={member.id} onClick={() => openConversation(member)}>
                          <span className="vip-contact-photo">
                            {member.avatar_url
                              ? <img src={member.avatar_url} alt={member.full_name} />
                              : <UserCircle size={38} />}
                            <i className={isOnline ? 'online-indicator online' : 'online-indicator'} />
                          </span>

                          <span className="vip-contact-details">
                            <b>{member.full_name}</b>
                            <small>
                              {isOnline ? 'Online' : formatLastSeen(member.last_seen_at)}
                            </small>
                            <small>{member.membership_tier} · {member.membership_status}</small>
                          </span>

                          <MessageCircle size={19} />
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="chat-title">
                    <div className="chat-heading">
                      {admin && (
                        <button className="chat-back" onClick={() => {
                          setSelected('')
                          setMessages([])
                          void loadMembers()
                        }}>
                          <ArrowLeft size={18} />
                        </button>
                      )}

                      {admin && selectedMember?.avatar_url ? (
                        <img className="chat-heading-avatar" src={selectedMember.avatar_url} alt="Member" />
                      ) : !admin && profileUrl ? (
                        <img className="chat-heading-avatar" src={profileUrl} alt="Profile" />
                      ) : (
                        <UserCircle size={34} />
                      )}

                      <div>
                        <h3>{admin ? selectedMember?.full_name || 'Member chat' : 'Private chat'}</h3>
                        <small>
                          {admin
                            ? onlineIds.includes(selected)
                              ? 'Online'
                              : formatLastSeen(selectedMember?.last_seen_at)
                            : `Management · ${management?.full_name || 'Management team'}`}
                        </small>
                      </div>
                    </div>

                    <MessageCircle />
                  </div>

                  <div className="chat-log">
                    {messages.map(m => (
                      <div className={m.sender_id === profile?.id ? 'message-line mine-line' : 'message-line'} key={m.id}>
                        {m.sender_avatar_url
                          ? <img className="chat-avatar" src={m.sender_avatar_url} alt="Sender" />
                          : <UserCircle className="chat-avatar-fallback" />}

                        <div className={m.sender_id === profile?.id ? 'bubble mine' : 'bubble'}>
                          {m.attachment_url && (
                            m.attachment_type === 'video'
                              ? <video className="chat-media" src={m.attachment_url} controls preload="metadata" />
                              : <a href={m.attachment_url} target="_blank" rel="noreferrer">
                                  <img className="chat-media" src={m.attachment_url} alt={m.attachment_name || 'Shared photo'} />
                                </a>
                          )}

                          {m.body && <p>{m.body}</p>}
                          <small>{new Date(m.created_at).toLocaleString()}</small>
                        </div>
                      </div>
                    ))}

                    {messages.length === 0 && (
                      <p className="muted">No messages yet. Start the conversation.</p>
                    )}
                  </div>

                  {!admin && profile?.membership_status !== 'approved' ? (
                    <p className="notice">Messaging unlocks after your membership is approved.</p>
                  ) : (
                    <form className="send-row" onSubmit={sendMessage}>
                      <label className="attach-btn" htmlFor="chat-media" title="Attach photo or video">
                        <Paperclip size={19} />
                      </label>

                      <input id="chat-media" type="file" accept="image/*,video/*" hidden
                        onChange={e => setMediaFile(e.target.files?.[0] || null)} />

                      <input placeholder="Write a message..." value={draft}
                        onChange={e => setDraft(e.target.value)} />

                      <button className="send-btn" type="submit"
                        disabled={busy || (!draft.trim() && !mediaFile)}>
                        <Send size={18} />
                      </button>

                      {mediaFile && <span className="file-chip">{mediaFile.name}</span>}
                    </form>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'announcements' && (
            <div className="panel">
              <h3>Announcements</h3>
              <p className="muted">Management announcements will appear here when enabled.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
