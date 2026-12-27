import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { api } from './server.mjs'

export default {
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: 'meridian-api',
      configureServer(server) {
        server.middlewares.use(api)
      },
    },
  ],
}
