import 'dotenv/config';
import http from 'node:http';
import { handleRequest } from './routes';

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('[OrderFlow API] Unhandled error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ success: false, error: 'Internal server error' }));
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`OrderFlow Serverless API running locally at http://localhost:${PORT}`);
});
