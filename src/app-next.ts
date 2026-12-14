import './styles.css';
import { mountDevApp } from './dev/mount';
import { libraryInfoCard } from './library';
import { libraryTab } from './library/ui';

mountDevApp(document.getElementById('app')!, {
  storagePrefix: 'mig.next.',
  badgeText: 'Dev 試作',
  moreInfo: [libraryInfoCard()],
  extensions: { tabs: libraryTab('mig.next.') },
});
