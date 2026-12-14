const repositories = [
  {
    name: 'Anza Agave',
    aliases: ['agave', 'anza agave'],
    repo: 'anza-xyz/agave',
    scope: 'Solana validator client',
    source: 'https://docs.anza.xyz/cli/install#download-prebuilt-binaries',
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
    name: 'Geth',
    aliases: ['geth', 'go-ethereum'],
    repo: 'ethereum/go-ethereum',
    scope: 'Ethereum execution client',
    source: 'https://geth.ethereum.org/docs/getting-started/installing-geth#build-from-source-code',
    checked: '2026-12-14'
  }
];

export function documentedRepositories(query) {
  const name = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return repositories.filter(project => project.aliases.includes(name));
}
