const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 8080;
const DB_FILE = path.join(__dirname, 'users.json');

// Initialize database file if it doesn't exist
if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify([], null, 2));
}

function getLanIPs() {
  const nets = os.networkInterfaces();
  const addrs = [];
  Object.keys(nets).forEach((name) => {
    nets[name].forEach((n) => {
      const familyV4 = typeof n.family === 'string' ? n.family === 'IPv4' : n.family === 4;
      if (familyV4 && !n.internal) addrs.push(n.address);
    });
  });
  return addrs;
}

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  console.log(`Incoming request: ${req.method} ${req.url}`);

  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  let pathname = parsedUrl.pathname;

  // Handle API endpoints
  if (pathname.startsWith('/api/')) {
        // Set CORS headers for API
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); // Added GET
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    if (req.method === 'POST' || req.method === 'GET') {
        let body = '';
        req.on('data', chunk => {
            body += chunk.toString();
        });
        
        req.on('end', () => {
            try {
                const data = body ? JSON.parse(body) : {};
                const users = JSON.parse(fs.readFileSync(DB_FILE));

                if (pathname === '/api/ping') {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'success', ok: true }));
                } else if (pathname === '/api/lan-info') {
                    const addresses = getLanIPs();
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'success', addresses }));
                } else if (pathname === '/api/device-event') {
                    const { deviceId, email, event, points } = data;
                    let payload = { status: 'success', received: { deviceId, email, event, points } };
                    if (typeof points === 'number' && email) {
                        const idx = users.findIndex(u => u.email === email);
                        if (idx !== -1) {
                            users[idx].points = (users[idx].points || 0) + points;
                            fs.writeFileSync(DB_FILE, JSON.stringify(users, null, 2));
                            payload.updated = { newTotal: users[idx].points };
                        } else {
                            payload.status = 'error';
                            payload.message = 'User not found';
                            res.writeHead(404, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify(payload));
                            return;
                        }
                    }
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify(payload));
                } else if (pathname === '/api/link-device') {
                    const { email, deviceId } = data;
                    if (!email || !deviceId) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'Email and deviceId required' }));
                        return;
                    }
                    const owner = users.find(u => Array.isArray(u.devices) && u.devices.includes(deviceId));
                    if (owner && owner.email !== email) {
                        res.writeHead(409, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'Device already linked to another account' }));
                        return;
                    }
                    const idx = users.findIndex(u => u.email === email);
                    if (idx === -1) {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'User not found' }));
                        return;
                    }
                    if (!Array.isArray(users[idx].devices)) users[idx].devices = [];
                    if (!users[idx].devices.includes(deviceId)) users[idx].devices.push(deviceId);
                    fs.writeFileSync(DB_FILE, JSON.stringify(users, null, 2));
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'success', devices: users[idx].devices }));
                } else if (pathname === '/api/session-complete') {
                    const { deviceId, completed } = data;
                    if (!deviceId) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'deviceId required' }));
                        return;
                    }
                    const userIndex = users.findIndex(u => Array.isArray(u.devices) && u.devices.includes(deviceId));
                    if (userIndex === -1) {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'Device not linked' }));
                        return;
                    }
                    const pts = completed ? 5 : 2;
                    users[userIndex].points = (users[userIndex].points || 0) + pts;
                    fs.writeFileSync(DB_FILE, JSON.stringify(users, null, 2));
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'success', pointsAdded: pts, newTotal: users[userIndex].points }));
                } else if (pathname === '/api/register') {
                    if (!data.username || !data.email || !data.password) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'Missing fields' }));
                        return;
                    }

                    if (users.find(u => u.email === data.email)) {
                        res.writeHead(409, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'Email already exists' }));
                        return;
                    }

                    // Create new user
                    const newUser = {
                        id: Date.now().toString(),
                        username: data.username,
                        email: data.email,
                        password: data.password,
                        points: 0
                    };

                    users.push(newUser);
                    fs.writeFileSync(DB_FILE, JSON.stringify(users, null, 2));

                    res.writeHead(201, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'success', message: 'Account created successfully' }));

                } else if (pathname === '/api/login') {
                    const user = users.find(u => u.email === data.email && u.password === data.password);
                    
                    if (user) {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ 
                            status: 'success', 
                            user: { username: user.username, email: user.email, points: user.points || 0 } 
                        }));
                    } else {
                        res.writeHead(401, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'Invalid credentials' }));
                    }
                } else if (pathname === '/api/update-points') {
                    const { email, points } = data;
                    const userIndex = users.findIndex(u => u.email === email);
                    
                    if (userIndex !== -1) {
                        users[userIndex].points = (users[userIndex].points || 0) + points;
                        fs.writeFileSync(DB_FILE, JSON.stringify(users, null, 2));
                        
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ 
                            status: 'success', 
                            newTotal: users[userIndex].points,
                            message: `Points updated: +${points}`
                        }));
                    } else {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'User not found' }));
                    }

                } else if (pathname === '/api/leaderboard') {
                    // Sort users by points (descending)
                    const leaderboard = users
                        .map(u => ({ username: u.username, points: u.points || 0 }))
                        .sort((a, b) => b.points - a.points)
                        .slice(0, 10); // Top 10

                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'success', leaderboard }));

                } else if (pathname === '/api/rank') {
                    const { email } = data;
                    if (!email) {
                        res.writeHead(400, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'Email required' }));
                        return;
                    }

                    // Calculate rank
                    const sortedUsers = users
                        .map(u => ({ email: u.email, points: u.points || 0 }))
                        .sort((a, b) => b.points - a.points);
                    
                    const rank = sortedUsers.findIndex(u => u.email === email) + 1;
                    const userPoints = sortedUsers.find(u => u.email === email)?.points || 0;

                    if (rank > 0) {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'success', rank, points: userPoints }));
                    } else {
                        res.writeHead(404, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ status: 'error', message: 'User not found' }));
                    }

                } else {
                    res.writeHead(404, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ status: 'error', message: 'API Endpoint not found' }));
                }
            } catch (e) {
                console.error(e);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ status: 'error', message: 'Server error' }));
            }
        });
    } else {
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', message: 'Method not allowed' }));
    }
    return;
  }

  // Handle Static Files
  if (pathname === '/') {
    pathname = '/index.html';
  }
  
  const safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
  const filePath = path.join(__dirname, safePath);
  
  const extname = String(path.extname(filePath)).toLowerCase();
  const contentType = mimeTypes[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code == 'ENOENT') {
        const notFoundPath = path.join(__dirname, '404.html');
        fs.readFile(notFoundPath, (err404, content404) => {
            if (err404) {
                res.writeHead(404);
                res.end(`404 Not Found`);
            } else {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end(content404, 'utf-8');
            }
        });
      } else {
        res.writeHead(500);
        res.end('Server Error: ' + error.code);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}/`);
  console.log(`Database file: ${DB_FILE}`);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
