import '../tokens.css';
import '../home/home.css';
import './pages.css';
import { ATHLETES } from '../art/roster';
import { Figure } from '../home/Figure';
import { Stretch } from '../Mark';
import { mode } from '../motion';
import { mount } from './mount';
import { Page, URLS } from './Shell';

mount(
  <Page>
    <section class="page-head lost">
      <h1>Out of bounds</h1>
      <p class="lead">This page does not exist, or it moved. The ghost has not seen it either.</p>
      <div class="actions">
        <a class="paint-btn is-ink" href={URLS.home}><Stretch>Back to the gym</Stretch></a>
        <a class="paint-btn" href={URLS.docs}><Stretch>Open the playbook</Stretch></a>
      </div>
      <div class="lost-ghost"><Figure athlete={ATHLETES.fade!} active={mode.value !== 'still'} label={false} /></div>
    </section>
  </Page>,
);
