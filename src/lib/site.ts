/** True in the build served from static hosting (GitHub Pages). There is no
    server there, so the board is read in the browser and devnet mode, which
    needs the server's keypair, is left out. */
export const STATIC_SITE = process.env.NEXT_PUBLIC_STATIC === "1";
