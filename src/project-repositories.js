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
  }
];

export function documentedRepositories(query) {
  const name = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return repositories.filter(project => project.aliases.includes(name));
}
