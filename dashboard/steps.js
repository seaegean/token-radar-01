// RadarSteps: the farm-plan generator for the token launch radar.
//
// One pure function of a protocol's own snapshot record. Both the entry program
// (which writes board.json) and the dashboard page (which renders the detail
// view) run this same file, so the steps a reader sees are the steps the board
// carries. No network, no dates, no hard-coded list of protocol names: every
// word comes from the protocol's category, its chains and its TVL.
//
// A step is a concrete action with what it costs and how long it takes. Nothing
// here promises a token: a protocol that records no token may still have one its
// record does not carry, and a farm plan positions a reader if one comes.

(function (root) {
  'use strict';

  // What one action costs on a chain, as the dashboard states it. Only the
  // busiest chains get their own line; anything else uses the default.
  var CHAIN_COST = {
    Ethereum: { action: '$5–$20', bridge: '$10–$40', gas: 'ETH' },
    Solana: { action: 'under $0.10', gas: 'SOL', bridge: '$1–$5' },
    Binance: { action: 'under $0.50', gas: 'BNB', bridge: '$1–$5' },
    Base: { action: 'under $0.50', gas: 'ETH', bridge: '$1–$5' },
    Arbitrum: { action: 'under $0.50', gas: 'ETH', bridge: '$1–$5' },
    Optimism: { action: 'under $0.50', gas: 'ETH', bridge: '$1–$5' },
    Polygon: { action: 'under $0.50', gas: 'POL', bridge: '$1–$5' },
    Avalanche: { action: 'under $1', gas: 'AVAX', bridge: '$1–$5' },
    Sui: { action: 'under $0.50', gas: 'SUI', bridge: '$1–$5' },
    Tron: { action: 'under $1', gas: 'TRX', bridge: '$1–$5' }
  };
  var DEFAULT_COST = { action: 'under $2', gas: "the chain's native gas token", bridge: '$1–$10' };

  function costOf(chain) {
    return CHAIN_COST[chain] || DEFAULT_COST;
  }

  // How much to put to work, by the protocol's size. A small protocol needs a
  // small position to register; a large one needs a real one to stand out.
  function amountFor(tvlUsd) {
    if (tvlUsd >= 1000000000) return '$500–$2,000';
    if (tvlUsd >= 100000000) return '$100–$500';
    return '$25–$100';
  }

  // The core interaction, by what the protocol does. Each one names the action,
  // not a slogan, and stays honest where farming is thin: a centralised
  // exchange rarely airdrops to on-chain users, and a bridge's points come from
  // volume across its routes, not from one crossing.
  function coreFor(category, name, chain) {
    switch (category) {
      case 'Dexs':
        return 'Swap through ' + name + ' and add liquidity to its largest pool on ' + chain;
      case 'Lending':
      case 'Collateral Markets':
      case 'Uncollateralized Lending':
        return 'Supply collateral on ' + name + ' and borrow a small amount against it on ' + chain;
      case 'Yield':
      case 'Yield Aggregator':
      case 'Farm':
      case 'Leveraged Farming':
        return 'Deposit into a ' + name + ' vault or strategy on ' + chain + ' and leave it earning';
      case 'Bridge':
      case 'Cross Chain Bridge':
      case 'Canonical Bridge':
        return 'Bridge assets through ' + name + ' between its supported chains, in two or three crossings';
      case 'RWA':
        return 'Finish any onboarding ' + name + ' requires, then hold or deposit into its tokenised offering on ' + chain;
      case 'Derivatives':
      case 'Options Vault':
      case 'Interest Rate Derivatives':
      case 'Basis Trading':
        return 'Open a small, low-leverage position on ' + name + ' on ' + chain + ' and manage it for a week';
      case 'CDP':
      case 'CDP Manager':
      case 'Dual-Token Stablecoin':
      case 'Stablecoin Wrapper':
        return 'Lock collateral on ' + name + ' and mint its stablecoin against it on ' + chain;
      case 'Liquid Staking':
      case 'Staking Pool':
        return 'Stake through ' + name + ' on ' + chain + ' and put the receipt token to work in DeFi';
      case 'Liquid Restaking':
      case 'Restaking':
      case 'Restaked BTC':
        return 'Restake through ' + name + ' on ' + chain + ' and hold the restaked position';
      case 'CEX':
      case 'CeDeFi':
        return 'Use ' + name + "'s on-chain products if it offers any, and keep activity on its own venue";
      case 'Risk Curators':
        return 'Deposit into a curated vault on ' + name + ' on ' + chain;
      case 'Onchain Capital Allocator':
        return 'Deposit into an allocation vault on ' + name + ' on ' + chain;
      case 'Payments':
      case 'Crypto Card Issuer':
        return 'Pay through ' + name + ' on ' + chain + ' a few times, in real amounts';
      case 'Prediction Market':
        return 'Take a few small positions on ' + name + ' on ' + chain + ', across different markets';
      case 'Insurance':
        return 'Buy cover from ' + name + ' on ' + chain + ' for a position you already hold';
      case 'Indexes':
        return 'Buy the ' + name + ' index on ' + chain + ' and hold it';
      case 'Liquidity Manager':
        return 'Open a managed liquidity position on ' + name + ' on ' + chain;
      case 'Governance Incentives':
        return 'Vote or delegate through ' + name + ' on ' + chain + ' and keep the position staked';
      case 'Privacy':
        return 'Use ' + name + "'s private transfer on " + chain + ' for a real payment';
      case 'OTC Marketplace':
        return 'Settle a small trade through ' + name + ' on ' + chain;
      default:
        return 'Use ' + name + "'s main product on " + chain + ' with a real position';
    }
  }

  // The plan itself: four steps, each naming a cost and a time.
  function buildSteps(row) {
    var name = row.name;
    var chain = (row.chains && row.chains[0]) || 'Ethereum';
    var cost = costOf(chain);
    var amount = amountFor(row.tvl_usd);
    var core = coreFor(row.category, name, chain);
    var otherChain = row.chains && row.chains.length > 1 ? row.chains[1] : chain;
    return [
      'Move about ' + amount + ' to ' + chain + ' first: bridge or buy in (about ' + cost.bridge + ' in fees, 5–15 minutes), and keep a little ' + cost.gas + ' aside for gas — each action below costs about ' + cost.action + ' on ' + chain + '.',
      core + ' with ' + amount + ' (about 10 minutes, gas about ' + cost.action + '). Leave the position open: steady use over weeks counts more than a single-day burst.',
      'Come back weekly for 4–8 weeks: repeat the core step and try a second feature — another pool, market or chain such as ' + otherChain + ' — so the address shows varied, sustained use, not one transaction.',
      'Watch ' + name + "'s official announcements for a points program or token claim, and keep the position until a claim opens: withdrawing early can void weeks of activity. A token is not promised; this positions you if one comes."
    ];
  }

  root.RadarSteps = { buildSteps: buildSteps, amountFor: amountFor, costOf: costOf };
})(typeof globalThis !== 'undefined' ? globalThis : this);
