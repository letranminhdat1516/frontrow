/* Solana devnet deployment of pm-AMM (https://predict-pm-amm.dev). The same
   program id also runs on mainnet with real USDC, so the devnet RPC and the
   mock USDC mint below must always travel together. */

export const DEVNET = {
  rpc: "https://api.devnet.solana.com",
  programId: "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
  /** Mock USDC, 6 decimals. No value. */
  usdcMint: "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
  faucetUrl: "https://pm-amm-devnet.vercel.app/api/faucet",
} as const;

/** Front Row markets are named "FR|<Jupiter market id>", so they can be found
    on chain without a database. YES means that side wins. */
export const MARKET_PREFIX = "FR|";

/** What a browser wallet signs to ask the server to open a market. */
export const openMessage = (key: string, ts: number) => `frontrow:open:${key}:${ts}`;

/** Links go to Solana Explorer, which reads both clusters. */
export const explorerTx = (signature: string, cluster?: "devnet") =>
  `https://explorer.solana.com/tx/${signature}${cluster ? `?cluster=${cluster}` : ""}`;

export const explorerAccount = (address: string) =>
  `https://explorer.solana.com/address/${address}?cluster=devnet`;
