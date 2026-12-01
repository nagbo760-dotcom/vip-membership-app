
import { useEffect, useState } from 'react'

type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export default function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [showPrompt, setShowPrompt] = useState(false)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const isAppInstalled =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true

    if (isAppInstalled) {
      setInstalled(true)
    }

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallEvent)
    }

    const handleInvite = () => {
      if (!isAppInstalled) {
        setShowPrompt(true)
      }
    }

    const handleInstalled = () => {
      setInstalled(true)
      setShowPrompt(false)
      setInstallEvent(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('vip-install-invite', handleInvite)
    window.addEventListener('appinstalled', handleInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('vip-install-invite', handleInvite)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  const installApp = async () => {
    if (installEvent) {
      try {
        await installEvent.prompt()
        const choice = await installEvent.userChoice

        if (choice.outcome === 'accepted') {
          setInstalled(true)
          setShowPrompt(false)
        }

        setInstallEvent(null)
      } catch {
        alert('Please open Chrome menu and select Install app.')
      }

      return
    }

    alert('To install VIP Membership, open the three-dot Chrome menu and select Install app. Then confirm Install.')
  }

  if (!showPrompt || installed) return null

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 99999,
      background: 'rgba(0,0,0,0.65)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20
    }}>
      <div style={{
        width: '100%',
        maxWidth: 360,
        background: '#fff',
        borderRadius: 18,
        padding: 28,
        textAlign: 'center',
        border: '2px solid #b89445',
        boxShadow: '0 15px 45px rgba(0,0,0,0.25)'
      }}>
        <div style={{ fontSize: 42, color: '#b89445' }}>♛</div>

        <h2 style={{ color: '#8b6b2d', marginBottom: 8 }}>
          Install VIP Membership
        </h2>

        <p style={{ color: '#555', lineHeight: 1.6 }}>
          Install our app on your phone for quick and easy access to your VIP account.
        </p>

        <button
          onClick={installApp}
          style={{
            width: '100%',
            padding: 15,
            marginTop: 15,
            background: '#b89445',
            color: '#fff',
            border: 0,
            borderRadius: 10,
            fontWeight: 'bold',
            fontSize: 15,
            cursor: 'pointer'
          }}
        >
          INSTALL NOW
        </button>
      </div>
    </div>
  )
}
