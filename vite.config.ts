import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins:[react(),VitePWA({
    registerType:'autoUpdate',
    includeAssets:['favicon.svg'],
    manifest:{name:'VIP Membership',short_name:'VIP Membership',description:'Private VIP class community',theme_color:'#090909',background_color:'#090909',display:'standalone',start_url:'/',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any maskable'}]}
  })]
})