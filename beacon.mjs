import { bls12_381 as bls } from '@noble/curves/bls12-381';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';

// League of Entropy quicknet (unchained BLS signatures in G1).
const publicKey = '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a';
const genesis = 1692803367000;
export const roundAt = ms => 1 + (ms - genesis) / 3000;
export const endpoint = (round, host='api') =>
  'https://' + host + '.drand.sh/v2/beacons/quicknet/rounds/' + round;

export function verify(round, beacon) {
  if (beacon.round !== round || !/^[a-f0-9]{96}$/.test(beacon.signature)) throw Error('Unexpected beacon');
  const message = new Uint8Array(8);
  new DataView(message.buffer).setBigUint64(0, BigInt(round));
  const signature = hexToBytes(beacon.signature);
  if (!bls.verifyShortSignature(signature, sha256(message), publicKey)) throw Error('Invalid signature');
  return bytesToHex(sha256(signature));
}

export async function fetchSeed(round, attempt) {
  const url = endpoint(round, ['api','api2','api3'][attempt % 3]);
  const response = await fetch(url, {signal:AbortSignal.timeout(9000), referrerPolicy:'no-referrer', credentials:'omit'});
  if (!response.ok) throw Error('Round unavailable');
  return verify(round, await response.json());
}
