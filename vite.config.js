import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { macroEndpoint } from './server.mjs'

export default {
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: 'ecb',
      configureServer(server) {
        server.middlewares.use(macroEndpoint)
      },
    },
  ],
}
