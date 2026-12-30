import {createHash, createPrivateKey, createPublicKey, randomBytes, sign} from 'node:crypto';

const table = 'desktop_licenses';
const validDevice = code => typeof code === 'string' && /^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(code);
const digest = code => createHash('sha256').update(code).digest('hex');

export function desktopLicenses(encodedKey, {insert, patch, rows, onReissue}) {
  const key = createPrivateKey({key:Buffer.from(encodedKey,'base64'), type:'pkcs8', format:'der'});
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Invalid desktop signing key');
  function certificate(device,product) {
    return 'PZ1.' + sign(null, Buffer.from('PayZina.Desktop/license/v1:' + product + ':' + device), key).toString('base64url');
  }
  return {
    publicKey: createPublicKey(key).export({type:'spki', format:'pem'}),
    reissue: certificate,
    async issue({kind, device, product}) {
      if (!['desktop','phone','backup'].includes(product)) return null;
      if (kind === 'online') {
        const serial = 'PZ2-' + randomBytes(16).toString('hex').toUpperCase().match(/.{4}/g).join('-');
        await insert(table,{kind, product, token_hash:digest(serial)});
        return serial;
      }
      if (kind !== 'offline' || !validDevice(device)) return null;
      const serial = certificate(device,product);
      // An administrator can replace a lost certificate for the same PC.
      if (!(await rows(table,'device_code',{device_code:'eq.'+device,product:'eq.'+product})).length) {
        await insert(table,{kind,product,token_hash:digest(serial),device_code:device,activated_at:new Date().toISOString()});
      } else if(onReissue) await onReissue(device,product);
      return serial;
    },
    async redeem({serial, device, product}) {
      if (!['desktop','phone','backup'].includes(product)) return null;
      if (!validDevice(device) || typeof serial !== 'string' || !/^PZ2-(?:[A-F0-9]{4}-){7}[A-F0-9]{4}$/.test(serial)) return null;
      const filter = {kind:'eq.online',product:'eq.'+product,token_hash:'eq.'+digest(serial)};
      // A single conditional UPDATE claims the voucher. A retry can only
      // recover a certificate for the same device after a lost response.
      let claimed;
      try {
        claimed = await patch(table,{...filter,device_code:'is.null'},{device_code:device,activated_at:new Date().toISOString()});
      } catch (error) {
        if (error.status === 409) return null;
        throw error;
      }
      const match = claimed.length ? claimed : await rows(table,'device_code',{...filter,device_code:'eq.'+device});
      return match.length === 1 && match[0].device_code === device ? certificate(device,product) : null;
    }
  };
}
