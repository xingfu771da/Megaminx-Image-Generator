import './styles.css';
import { mountDevApp } from './dev/mount';
import { libraryInfoCard } from './library';

mountDevApp(document.getElementById('app')!, {
  storagePrefix: 'mig.next.',
  badgeText: 'Dev 試作',
  moreInfo: [libraryInfoCard()],
});
