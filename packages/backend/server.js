import { createQuizServer } from './app.js';

const PORT = Number(process.env.PORT) || 3001;
const { server, store } = createQuizServer();

server.listen(PORT, () => {
  console.log(`[AWS-Gamify Backend] Listening on http://localhost:${PORT} (store: ${store.mode})`);
});
