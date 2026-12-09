// Server lokal untuk testing tanpa Vercel CLI:  npm run dev  → http://localhost:3000
import { listen } from '../lib/serve.js';

listen(process.env.PORT || 3000, 'CRS dev server');
