import { parseRepo } from './core.js';

const repositories = [
  {
    name: 'Bitcoin Core',
    aliases: ['bitcoin', 'bitcoin core'],
    repo: 'bitcoin/bitcoin',
    scope: 'Bitcoin full-node and wallet implementation',
    source: 'https://bitcoincore.org/en/contribute/',
    checked: '2026-12-14'
  },
  {
    name: 'Anza Agave',
    aliases: ['solana', 'agave', 'anza agave'],
    repo: 'anza-xyz/agave',
    scope: 'Solana validator client',
    source: 'https://docs.anza.xyz/cli/install#download-prebuilt-binaries',
    checked: '2026-12-14'
  },
  {
    name: 'Solana Kit',
    aliases: ['solana', 'solana kit'],
    repo: 'anza-xyz/kit',
    scope: 'TypeScript SDK for building Solana applications',
    source: 'https://solana.com/developers/docs/clients/official/javascript#solana-kit',
    checked: '2026-12-14'
  },
  {
    name: 'Foundry',
    aliases: ['foundry'],
    repo: 'foundry-rs/foundry',
    scope: 'Ethereum development toolchain',
    source: 'https://www.getfoundry.sh/introduction/installation/#precompiled-binaries',
    checked: '2026-12-14'
  },
  {
    name: 'Ethereum · Geth',
    aliases: ['ethereum', 'geth', 'go-ethereum'],
    repo: 'ethereum/go-ethereum',
    scope: 'Go implementation of an Ethereum execution client',
    source: 'https://geth.ethereum.org/docs/getting-started/installing-geth#build-from-source-code',
    checked: '2026-12-14'
  },
  {
    name: 'Arbitrum Nitro',
    aliases: ['arbitrum', 'arbitrum nitro'],
    repo: 'OffchainLabs/nitro',
    scope: 'Node software for Arbitrum chains',
    source: 'https://docs.arbitrum.io/run-a-node/nitro/build-nitro-locally#step-2-download-the-nitro-source-code',
    checked: '2026-12-14'
  },
  {
    name: 'Optimism',
    aliases: ['optimism', 'op stack', 'op-node'],
    repo: 'ethereum-optimism/optimism',
    scope: 'OP Stack monorepo including the op-node rollup client',
    source: 'https://docs.optimism.io/op-stack/components/op-node',
    checked: '2026-12-15'
  },
  {
    name: 'AvalancheGo',
    aliases: ['avalanche', 'avalanchego'],
    repo: 'ava-labs/avalanchego',
    scope: 'Go implementation of an Avalanche node',
    source: 'https://build.avax.network/docs/nodes/run-a-node/from-source',
    checked: '2026-12-15'
  },
  {
    name: 'Sui',
    aliases: ['sui', 'sui network'],
    repo: 'MystenLabs/sui',
    scope: 'Sui node, client and developer tools',
    source: 'https://docs.sui.io/references/contribute/sui-environment',
    checked: '2026-12-15'
  },
  {
    name: 'Aptos',
    aliases: ['aptos', 'aptos core', 'aptos-core'],
    repo: 'aptos-labs/aptos-core',
    scope: 'Aptos node and core libraries',
    source: 'https://aptos.dev/network/nodes/building-from-source',
    checked: '2026-12-15'
  },
  {
    name: 'Vite',
    aliases: ['vite'],
    repo: 'vitejs/vite',
    scope: 'Frontend build tool and development server',
    source: 'https://vite.dev/guide/#using-unreleased-commits',
    checked: '2026-12-15',
    caseStudy: './cases/vite.html'
  },
  {
    name: 'React',
    aliases: ['react', 'react.js', 'reactjs'],
    repo: 'react/react',
    scope: 'Library for building user interfaces',
    source: 'https://react.dev/versions#changelog',
    checked: '2026-12-15'
  },
  {
    name: 'Vue',
    aliases: ['vue', 'vue.js', 'vuejs', 'vue 3'],
    repo: 'vuejs/core',
    scope: 'Core framework for Vue 3 user interfaces',
    source: 'https://vuejs.org/about/releases.html#pre-releases',
    checked: '2026-12-15'
  },
  {
    name: 'Next.js',
    aliases: ['next.js', 'nextjs', 'next js'],
    repo: 'vercel/next.js',
    scope: 'React framework for web applications',
    source: 'https://nextjs.org/governance#additional-resources',
    checked: '2026-12-15'
  }
];

export function documentedRepositories(query) {
  if (query.includes('/')) {
    // Never fall back to a project name when the owner or URL is ambiguous.
    let repo;
    try { repo = parseRepo(query); }
    catch { return []; }
    return repositories.filter(project => project.repo.toLowerCase() === repo);
  }
  const name = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return repositories.filter(project => project.aliases.includes(name));
}
