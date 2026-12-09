// Server produksi untuk hosting di internal bank:  npm start
// Atur env lewat .env server / systemd / container. Lihat docs/PANDUAN-HOSTING-INTERNAL.md.
import { listen } from '../lib/serve.js';

listen(process.env.PORT || 3000, 'CRS Konsumer');
