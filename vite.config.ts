import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev server binds to 0.0.0.0 so you can open the console from another
// machine on the lab network (e.g. a laptop pointing at the robot PC).
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
});
