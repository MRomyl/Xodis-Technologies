import { defineConfig } from '@playwright/test'

const origin='http://127.0.0.1:3110'
export default defineConfig({
  testDir:'tests/e2e',
  workers:1,
  use:{
    baseURL:origin,
    trace:'retain-on-failure',
    launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined},
  },
  webServer:{
    command:'npm start',
    url:origin+'/api/health',
    env:{PORT:'3110',PUBLIC_URL:origin,NODE_ENV:'production',PORTFOLIO_DEMO:'true',DEMO_MODE:'true',
      STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:'',SMTP_URL:'',AUTHORIZED_FEEDS:'{}'},
    reuseExistingServer:false,
  },
})
