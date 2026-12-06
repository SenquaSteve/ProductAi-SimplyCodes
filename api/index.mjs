// Vercel serverless entry: every /api/* request goes to the same handler the local server uses.
export { handle as default } from '../server.mjs';
