import './styles.css';
import { mountShell } from './editor/shell';

mountShell(document.getElementById('app')!, { edition: 'release' });
