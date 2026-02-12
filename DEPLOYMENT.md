# 🚀 Deployment Guide

## Quick Deploy (Free Hosting)

### Step 1: Deploy Backend to Render.com

1. **Sign up** at [render.com](https://render.com)
2. Click **"New +"** → **"Web Service"**
3. Connect your GitHub repository (or upload code)
4. Configure:
   - **Name**: `uno-backend`
   - **Root Directory**: `backend`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Environment Variables**:
     - `NODE_ENV` = `production`
     - `PORT` = `4000`
5. Click **"Create Web Service"**
6. Copy your backend URL: `https://uno-backend-xxxx.onrender.com`

### Step 2: Deploy Frontend to Vercel

1. **Install Vercel CLI**:
   ```powershell
   npm install -g vercel
   ```

2. **Navigate to frontend**:
   ```powershell
   cd frontend
   ```

3. **Create `.env.production` file**:
   ```
   VITE_SERVER_URL=https://uno-backend-xxxx.onrender.com
   ```

4. **Deploy**:
   ```powershell
   vercel --prod
   ```

5. Follow prompts, copy your frontend URL

### Step 3: Update CORS

1. Go back to Render.com → Your backend service
2. Add environment variable:
   - `CORS_ORIGIN` = `https://your-app.vercel.app`
3. Save and redeploy

✅ **Done!** Share your Vercel URL with friends!

---

## Alternative: Railway (Easiest!)

1. Sign up at [railway.app](https://railway.app)
2. Click **"New Project"** → **"Deploy from GitHub"**
3. Select your repo
4. Railway auto-detects both services!
5. Add environment variables in dashboard
6. Get URLs for both services

**Cost**: ~$5-10/month with usage

---

## Self-Hosting on VPS (DigitalOcean/AWS)

### Requirements
- Ubuntu 22.04 server
- Node.js 18+
- Nginx
- PM2
- Domain name (optional)

### Setup Script

```bash
# Install Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PM2
sudo npm install -g pm2

# Clone your repo
git clone https://github.com/yourusername/uno-for-us.git
cd uno-for-us

# Setup backend
cd backend
npm install
npm run build
pm2 start dist/server.js --name uno-backend

# Setup frontend  
cd ../frontend
npm install
npm run build

# Install Nginx
sudo apt install nginx

# Create Nginx config
sudo nano /etc/nginx/sites-available/uno
```

**Nginx Configuration** (`/etc/nginx/sites-available/uno`):

```nginx
server {
    listen 80;
    server_name yourdomain.com;

    # Frontend
    location / {
        root /home/ubuntu/uno-for-us/frontend/dist;
        try_files $uri $uri/ /index.html;
    }

    # Backend API
    location /socket.io/ {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }

    location /health {
        proxy_pass http://localhost:4000;
    }

    location /stats {
        proxy_pass http://localhost:4000;
    }
}
```

**Enable site**:
```bash
sudo ln -s /etc/nginx/sites-available/uno /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

**Auto-restart on reboot**:
```bash
pm2 startup
pm2 save
```

---

## Environment Variables Reference

### Backend (.env)
```
PORT=4000
NODE_ENV=production
CORS_ORIGIN=https://your-frontend-url.com
```

### Frontend (.env.production)
```
VITE_SERVER_URL=https://your-backend-url.com
```

---

## SSL/HTTPS (Free with Let's Encrypt)

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

Auto-renewal:
```bash
sudo certbot renew --dry-run
```

---

## Monitoring & Logs

### PM2 Logs
```bash
pm2 logs uno-backend
pm2 monit
```

### Nginx Logs
```bash
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

---

## Troubleshooting

### "WebSocket connection failed"
- Check CORS_ORIGIN matches your frontend URL
- Ensure backend is running: `pm2 status`
- Check firewall: `sudo ufw allow 4000`

### "Cannot connect to server"
- Verify backend URL in frontend .env
- Check backend logs: `pm2 logs`
- Test health endpoint: `curl https://backend-url/health`

### "Room not found after refresh"
- Rooms are in-memory only
- For persistence, add Redis (optional upgrade)

---

## Cost Breakdown

### Free Tier
- **Render**: 750 hours/month free
- **Vercel**: Unlimited deployments
- **Total**: $0/month (with cold starts)

### Paid Hosting
- **Railway**: $5-10/month
- **DigitalOcean**: $6/month (1GB RAM)
- **Heroku**: $7/month each service = $14/month

### Domain (Optional)
- **Namecheap**: ~$10/year
- **Cloudflare**: Free DNS + CDN

---

## Recommended Setup for Production

1. **Backend**: Render.com or Railway
2. **Frontend**: Vercel or Netlify
3. **Domain**: Optional but professional
4. **SSL**: Automatic with all platforms

**Total Monthly Cost**: $0-10 depending on traffic

---

## Performance Tips

1. **Enable gzip compression** (Nginx handles this)
2. **Use CDN** for static assets (Vercel does this)
3. **Add Redis** for room persistence (optional)
4. **Scale horizontally** if >100 concurrent users
5. **Monitor with** Railway metrics or PM2

---

## Next Steps

1. Push code to GitHub
2. Deploy backend to Render
3. Deploy frontend to Vercel  
4. Share link with friends!
5. (Optional) Buy domain and setup SSL

Need help? Check the logs and error messages first!
