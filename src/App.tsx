import { useEffect, useState } from 'react';
import { Cena } from './cena/Cena.tsx';
import { ROOM_CODE } from '../shared/protocol.ts';
import { Home } from './screens/Home.tsx';
import { RoomEntry } from './screens/RoomEntry.tsx';
import { Privacy } from './screens/Privacy.tsx';
import { Notice } from './screens/Notice.tsx';

export const go = (path: string) => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); };

export const App = () => <><Cena /><Page /></>;

function Page() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    addEventListener('popstate', update);
    return () => removeEventListener('popstate', update);
  }, []);
  const code = /^\/s\/([^/]+)\/?$/.exec(path)?.[1];
  if (code) return ROOM_CODE.test(code) ? <RoomEntry key={code} code={code} /> : <Notice title="Este convite não é válido" text="Confira se o link veio completo ou peça um novo." />;
  if (path === '/privacidade') return <Privacy />;
  return path === '/' ? <Home /> : <Notice title="Página não encontrada" text="O endereço não existe." />;
}
