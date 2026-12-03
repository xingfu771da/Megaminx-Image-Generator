import './styles.css';
import { mountShell } from './editor/shell';
import { devFeatures } from './dev';

const info = devFeatures();
const extra = document.createElement('section');
extra.className = 'card dev-info';
extra.dataset.marker = info.marker;
extra.innerHTML = '<h2>Dev 版だけの機能（予定）</h2>';
const ul = document.createElement('ul');
for (const f of info.features) {
  const li = document.createElement('li');
  li.textContent = f;
  ul.append(li);
}
extra.append(ul);

mountShell(document.getElementById('app')!, { edition: 'dev', extra });
