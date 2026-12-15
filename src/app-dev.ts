import './styles.css';
import { mountDevApp } from './dev/mount';
import { libraryTab } from './library/ui';

mountDevApp(document.getElementById('app')!, {
  storagePrefix: 'mig.',
  badgeText: 'Dev',
  extensions: { tabs: libraryTab('mig.') },
});
