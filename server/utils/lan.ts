import os from 'node:os';
import QRCode from 'qrcode';

export const MOBILE_ACCESS_URL = 'https://cocina-flujo.onrender.com/';

export interface LanInfo {
  port: number;
  urls: string[];
  primaryUrl: string;
  firewallLinux: string;
  firewallWindows: string;
}

function isPrivateIpv4(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export function getLanInfo(port: number): LanInfo {
  const ifaces = os.networkInterfaces();
  const ips: string[] = [];

  for (const name of Object.keys(ifaces)) {
    const list = ifaces[name] ?? [];
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal && isPrivateIpv4(addr.address)) {
        ips.push(addr.address);
      }
    }
  }

  const urls = ips.length > 0 ? ips.map((ip) => `http://${ip}:${port}`) : [`http://localhost:${port}`];

  const primaryUrl = urls[0] ?? `http://localhost:${port}`;

  return {
    port,
    urls,
    primaryUrl,
    firewallLinux: `sudo ufw allow ${port}/tcp`,
    firewallWindows: `New-NetFirewallRule -DisplayName "CocinaFlujo${port}" -Direction Inbound -Protocol TCP -LocalPort ${port} -Action Allow`,
  };
}

export async function generateMobileQrDataUrl(): Promise<string> {
  return QRCode.toDataURL(MOBILE_ACCESS_URL, {
    width: 220,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#f8fafc',
    },
  });
}
