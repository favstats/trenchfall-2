import {cpSync} from 'node:fs';
import {resolve} from 'node:path';
import {defineConfig} from 'vite';

// Trenchfall 2 loads its models and textures at runtime, so the build carries them along
let outDir='dist';
const trenchfall2Assets={name:'trenchfall2-assets',apply:'build',configResolved(c){outDir=resolve(c.root,c.build.outDir);},closeBundle(){cpSync('trenchfall2/assets',outDir+'/trenchfall2/assets',{recursive:true});}};

export default defineConfig({
  base:'./',
  publicDir:false,
  plugins:[trenchfall2Assets],
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        index: 'index.html',
        trenchfall: 'trenchfall.html',
        campaign: 'campaign.html',
        skirmish: 'skirmish.html',
        classic: 'index-classic.html',
        kestrel: 'kestrel.html',
        winterfell: 'winterfell.html',
        hadal: 'hadal.html',
        noclip: 'noclip.html',
        bannerfall: 'bannerfall.html',
        deadweight: 'deadweight.html',
        reclamation: 'reclamation.html',
        trenchfall2: 'trenchfall2.html',
      },
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three';
          if (id.includes('/node_modules/')) return 'vendor';
        },
      },
    },
  },
});
