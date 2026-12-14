import './styles.css';
import { mountDevApp } from './dev/mount';

mountDevApp(document.getElementById('app')!, { storagePrefix: 'mig.', badgeText: 'Dev' });
