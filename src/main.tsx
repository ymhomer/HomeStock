import { IonApp, IonContent, IonIcon, setupIonicReact } from '@ionic/react';
import { addOutline, cubeOutline, homeOutline, layersOutline, listOutline, searchOutline, settingsOutline } from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { backupText, createInventory, readBackup, spacePath, spaceTrail, type Inventory, type Item, type Lot } from './inventory';
import '@ionic/react/css/core.css';
import './style.css';

setupIonicReact();
const repository = createInventory();
const tabs = [
  ['Home', homeOutline], ['Items', cubeOutline], ['Spaces', layersOutline], ['Activity', listOutline],
] as const;
type Page = typeof tabs[number][0] | 'Settings';
type QuickMode = 'search' | 'Used' | 'Moved';
type Panel =
  | { kind: 'quick'; mode: QuickMode }
  | { kind: 'batch'; item: Item; action: 'Used' | 'Moved' }
  | { kind: 'add'; space: string | null; item?: Item }
  | { kind: 'space'; parent: string | null }
  | { kind: 'item'; item: Item; location?: string | null }
  | { kind: 'change'; lot: Lot; action: 'Used' | 'Moved' }
  | { kind: 'restore'; text: string; data: Inventory };

const text = (data: FormData, key: string) => String(data.get(key) ?? '');
const locationValue = (data: FormData, key: string) => text(data, key) || null;
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
function downloadBackup(contents: string, name: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function localDate(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function Dialog({ title, onClose, canGoBack, children }: { title: string; onClose: () => void; canGoBack: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-dialog-focus]')?.focus();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="dialog-head">
      <h2 id="dialog-title">{title}</h2>
      <button type="button" className="quiet" onClick={onClose}>{canGoBack ? 'Back' : 'Close'}</button>
    </header>
    {children}
  </dialog>;
}

function SpacePicker({ spaces, initial, excluded }: { spaces: Inventory['spaces']; initial: string | null; excluded?: string | null }) {
  const [selected, setSelected] = useState(initial);
  const [parent, setParent] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const current = spaces.find((space) => space.id === parent);
  return <fieldset className="space-picker">
    <legend>Space</legend>
    <input type="hidden" name="space" value={selected ?? ''} />
    <button type="button" aria-expanded={browsing} onClick={() => setBrowsing(!browsing)}>
      {selected === excluded ? 'Choose a destination' : spacePath(spaces, selected)}
    </button>
    {browsing && <div className="picker">
      <p>{parent === null ? 'All spaces' : spacePath(spaces, parent)}</p>
      <div className="actions">
        {current && <button type="button" onClick={() => setParent(current.parent)}>Back</button>}
        {excluded !== parent && <button type="button" className="primary" onClick={() => {
          setSelected(parent); setBrowsing(false);
        }}>{parent === null ? 'Select Unassigned' : 'Select this space'}</button>}
      </div>
      <ul className="rows">{spaces.filter((space) => space.parent === parent).map((space) =>
        <li key={space.id}><button type="button" className="row" onClick={() => setParent(space.id)}>{space.name}<span aria-hidden="true">›</span></button></li>)}</ul>
    </div>}
  </fieldset>;
}

function App() {
  const [data, setData] = useState<Inventory>();
  const [loadError, setLoadError] = useState('');
  const [page, setPage] = useState<Page>('Home');
  const [space, setSpace] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState<Panel>();
  const [previousPanels, setPreviousPanels] = useState<Panel[]>([]);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<'All' | 'Items' | 'Spaces'>('All');
  const [itemName, setItemName] = useState('');
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  useEffect(() => {
    const subscription = liveQuery(repository.read).subscribe({ next: setData, error: (error) => setLoadError(errorText(error)) });
    return () => subscription.unsubscribe();
  }, []);

  const open = (value: Panel) => {
    setFormError('');
    setPreviousPanels([]);
    if (value.kind === 'add') setItemName('');
    setPanel(value);
  };
  const drill = (value: Panel) => {
    if (panel) setPreviousPanels([...previousPanels, panel]);
    setFormError('');
    setPanel(value);
  };
  const startQuick = (mode: QuickMode) => {
    setQuickQuery('');
    setQuickFilter('All');
    open({ kind: 'quick', mode });
  };
  const showPage = (value: Page) => { setNotice(''); setPage(value); };
  const close = () => {
    if (saving.current) return;
    setFormError('');
    setPanel(previousPanels.at(-1));
    setPreviousPanels(previousPanels.slice(0, -1));
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!panel || saving.current) return;
    const fields = new FormData(event.currentTarget);
    saving.current = true;
    setBusy(true);
    setFormError('');
    try {
      if (panel.kind === 'add') {
        await repository.acquire(panel.item?.id ?? null, text(fields, 'name'), Number(text(fields, 'minimum')),
          Number(text(fields, 'quantity')), locationValue(fields, 'space'), text(fields, 'expiry'));
      } else if (panel.kind === 'space') {
        await repository.addSpace(text(fields, 'name'), panel.parent);
      } else if (panel.kind === 'change') {
        await repository.change(panel.lot.id, Number(text(fields, 'quantity')), panel.action, locationValue(fields, 'space'));
      } else if (panel.kind === 'restore') {
        await repository.restore(panel.text);
        setSpace(null);
      }
      setNotice(panel.kind === 'restore' ? 'Backup restored. Your previous inventory is available in Settings.' : 'Saved.');
      setPreviousPanels([]);
      setPanel(undefined);
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function chooseBackup(file?: File) {
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose a backup smaller than 20 MB.');
      const contents = await file.text();
      open({ kind: 'restore', text: contents, data: readBackup(contents) });
    } catch (error) {
      setNotice(errorText(error));
    }
  }

  if (loadError || !data) return <IonApp><IonContent><main className="page">
    <h1>HomeStock</h1><p role="status">{loadError ? `Could not open local inventory. ${loadError}` : 'Opening inventory…'}</p>
  </main></IonContent></IonApp>;

  const total = (item: Item, location?: string | null) => data.lots
    .filter((lot) => lot.item === item.id && (location === undefined || lot.space === location))
    .reduce((sum, lot) => sum + lot.quantity, 0);
  const childSpaces = data.spaces.filter((candidate) => candidate.parent === space);
  const currentSpace = data.spaces.find((candidate) => candidate.id === space);
  const trail = spaceTrail(data.spaces, space);
  const itemsHere = data.items.filter((item) => total(item, space) > 0);
  const matchesItem = (item: Item, q: string) => !q || item.name.toLowerCase().includes(q) ||
    data.lots.some((lot) => lot.item === item.id && spacePath(data.spaces, lot.space).toLowerCase().includes(q));
  const matchingItems = data.items.filter((item) => matchesItem(item, query.trim().toLowerCase()));
  const quickTerm = quickQuery.trim().toLowerCase();
  const quickItems = data.items.filter((item) => matchesItem(item, quickTerm) &&
    (panel?.kind !== 'quick' || panel.mode === 'search' || total(item) > 0));
  const quickSpaces = data.spaces.filter((entry) => spacePath(data.spaces, entry.id).toLowerCase().includes(quickTerm));
  const exactMatches = itemName.trim() ? data.items.filter((item) =>
    item.name.toLowerCase() === itemName.trim().toLowerCase()) : [];
  const today = localDate(new Date());
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);
  const expiry = data.lots.filter((lot) => lot.expiry && lot.expiry <= localDate(nextWeek))
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  const low = data.items.filter((item) => item.minimum > 0 && total(item) <= item.minimum);
  const itemRows = (items: Item[], location?: string | null) => <ul className="rows">{items.map((item) =>
    <li key={item.id}><button className="row" onClick={() => open({ kind: 'item', item, location })}>
      <span>{item.name}</span><span className="meta">{total(item, location)} in stock</span>
    </button></li>)}</ul>;
  const showSpace = (id: string | null) => { setSpace(id); showPage('Spaces'); };

  const chooseQuickItem = (item: Item, mode: QuickMode) => {
    if (mode === 'search') { drill({ kind: 'item', item }); return; }
    const lots = data.lots.filter((lot) => lot.item === item.id);
    if (lots.length === 1) drill({ kind: 'change', lot: lots[0], action: mode });
    else drill({ kind: 'batch', item, action: mode });
  };

  return <IonApp>
    <header className="shell-header"><button className="brand" onClick={() => showPage('Home')}>HomeStock</button>
      <button className="icon-button" aria-label="Settings" onClick={() => showPage('Settings')}><IonIcon icon={settingsOutline} aria-hidden="true" /></button>
    </header>
    <IonContent key={page === 'Spaces' ? space ?? page : page}>
      <main className="page">
        {page === 'Spaces' && currentSpace && <nav className="breadcrumbs" aria-label="Space path">
          <ol>
            <li><button className="quiet" onClick={() => showSpace(null)}>All spaces</button></li>
            {trail.map((entry) => <li key={entry.id}>
              <span aria-hidden="true">›</span>
              {entry.id === space ? <span aria-current="page">{entry.name}</span>
                : <button className="quiet" onClick={() => showSpace(entry.id)}>{entry.name}</button>}
            </li>)}
          </ol>
        </nav>}
        <h1>{page === 'Home' ? 'Home inventory' : page === 'Spaces' ? currentSpace?.name ?? 'All spaces' : page}</h1>
        {notice && <p className="notice" role="status">{notice}</p>}
        {page === 'Home' && <>
          <button className="home-search" onClick={() => startQuick('search')}>
            <IonIcon icon={searchOutline} aria-hidden="true" /> Search items or spaces
          </button>
          <div className="actions" aria-label="Inventory actions">
            <button className="primary" onClick={() => open({ kind: 'add', space: null })}>
              <IonIcon icon={addOutline} aria-hidden="true" /> Add item</button>
            <button onClick={() => startQuick('Used')}>Use / remove</button>
            <button onClick={() => startQuick('Moved')}>Move item</button>
          </div>
          <section><h2>Needs attention</h2>
            {!low.length && !expiry.length && <p className="empty">{data.items.length ? 'Nothing needs attention.' : 'No items yet.'}</p>}
            {low.length > 0 && <><h3>Restock needed</h3>{itemRows(low)}</>}
            {expiry.length > 0 && <><h3>Expired or due within 7 days</h3><ul className="rows">{expiry.map((lot) => {
              const item = data.items.find((candidate) => candidate.id === lot.item)!;
              return <li key={lot.id}><button className="row" onClick={() => open({ kind: 'item', item })}>
                <span>{item.name}</span><span className="meta">{lot.expiry < today ? 'Expired ' : 'Due '}{lot.expiry}</span>
              </button></li>;
            })}</ul></>}
          </section>
          <section><h2>Spaces</h2>
            {data.spaces.length > 0 && <ul className="rows">{data.spaces.filter((entry) => entry.parent === null).slice(0, 6).map((entry) =>
              <li key={entry.id}><button className="row" onClick={() => showSpace(entry.id)}>{entry.name}</button></li>)}</ul>}
            <div className="actions"><button onClick={() => showSpace(null)}>Browse spaces</button></div>
          </section>
        </>}
        {page === 'Items' && <>
          <search className="search"><IonIcon icon={searchOutline} aria-hidden="true" />
            <input type="search" aria-label="Filter items" placeholder="Filter items" value={query} onChange={(event) => setQuery(event.target.value)} />
          </search>
          <div className="actions"><button className="primary" onClick={() => open({ kind: 'add', space: null })}>Add item</button></div>
          {matchingItems.length ? itemRows(matchingItems) : <p className="empty">{query.trim() ? 'No matching items.' : 'No items yet.'}</p>}
        </>}
        {page === 'Spaces' && <>
          <div className="actions space-actions">
            {currentSpace && <button className="primary" onClick={() => open({ kind: 'add', space })}>Add item here</button>}
            <button className={currentSpace ? undefined : 'primary'} onClick={() => open({ kind: 'space', parent: space })}>
              {currentSpace ? 'Add subspace' : 'Add space'}
            </button>
          </div>
          <section aria-labelledby="space-children">
            <h2 id="space-children">{currentSpace ? 'Subspaces' : 'Top-level spaces'}</h2>
            {childSpaces.length === 0
              ? <p className="empty">{currentSpace ? 'No subspaces here yet.' : 'No spaces yet. Add your first room or storage area.'}</p>
              : <ul className="rows">{childSpaces.map((entry) => <li key={entry.id}>
                <button className="row" onClick={() => showSpace(entry.id)}><span>{entry.name}</span><span aria-hidden="true">›</span></button>
              </li>)}</ul>}
          </section>
          <section aria-labelledby="space-items">
            <h2 id="space-items">{currentSpace ? 'Items in this space' : 'Unassigned items'}</h2>
            {itemsHere.length > 0 ? itemRows(itemsHere, space)
              : <p className="empty">{currentSpace ? 'No items stored directly here.' : 'No unassigned items.'}</p>}
          </section>
        </>}
        {page === 'Activity' && (data.entries.length ? <ul className="rows">{data.entries.map((entry) =>
          <li className="log" key={entry.id}><strong>{entry.action} {entry.quantity} × {entry.name}</strong>
            <span className="meta">{new Date(entry.date).toLocaleString()}</span></li>)}</ul> : <p className="empty">No activity yet.</p>)}
        {page === 'Settings' && <section><h2>Backup and restore</h2><p>Your inventory is stored in this browser.</p>
          <div className="actions"><button onClick={async () => {
            try { downloadBackup(backupText(await repository.read()), 'homestock-backup.json'); }
            catch (error) { setNotice(errorText(error)); }
          }}>Export backup</button><button onClick={async () => {
            try {
              const recovered = await repository.readRecovery();
              if (recovered) downloadBackup(recovered, 'homestock-before-restore.json');
              else setNotice('No previous restore backup is available.');
            } catch (error) { setNotice(errorText(error)); }
          }}>Export pre-restore backup</button></div>
          <label>Import HomeStock backup <input type="file" accept=".json,application/json" onChange={(event) => {
            void chooseBackup(event.target.files?.[0]); event.target.value = '';
          }} /></label>
        </section>}
      </main>
    </IonContent>
    <nav className="tab-bar" aria-label="Main navigation">{tabs.map(([name, icon]) =>
      <button key={name} aria-current={page === name ? 'page' : undefined} onClick={() => name === 'Spaces' ? showSpace(null) : showPage(name)}>
        <IonIcon icon={icon} aria-hidden="true" />{name}</button>)}</nav>
    {panel && <Dialog key={panel.kind} title={panel.kind === 'quick'
      ? panel.mode === 'search' ? 'Search' : panel.mode === 'Used' ? 'Use / remove' : 'Move item'
      : panel.kind === 'batch' ? 'Choose a stock batch'
      : panel.kind === 'item' ? panel.item.name
      : panel.kind === 'add' ? (panel.item ? `Restock ${panel.item.name}` : 'Add item')
      : panel.kind === 'space' ? (panel.parent === null ? 'Add space' : 'Add subspace')
      : panel.kind === 'restore' ? 'Restore backup'
      : panel.action === 'Moved' ? 'Move stock' : 'Use stock'} onClose={close} canGoBack={previousPanels.length > 0}>
      {panel.kind === 'quick' ? <div className="quick-panel">
        <search className="search">
          <input type="search" name="query" data-dialog-focus aria-label="Search items or spaces"
            placeholder={panel.mode === 'search' ? 'Find items or spaces' : 'Find items in stock'}
            value={quickQuery} onChange={(event) => setQuickQuery(event.target.value)} />
        </search>
        {panel.mode === 'search' && <div className="actions" aria-label="Search scope">
          {(['All', 'Items', 'Spaces'] as const).map((filter) =>
            <button key={filter} aria-pressed={quickFilter === filter} onClick={() => setQuickFilter(filter)}>{filter}</button>)}
        </div>}
        <div className="quick-results">
          {(panel.mode !== 'search' || quickFilter !== 'Spaces') && <>
            <h3>Items</h3>
            {quickItems.length === 0 ? <p className="empty">{quickTerm ? 'No matching items.' : 'No items available.'}</p>
              : <ul className="rows">{quickItems.map((item) =>
                <li key={item.id}><button className="row" onClick={() => chooseQuickItem(item, panel.mode)}>
                  <span>{item.name}</span><span className="meta">{total(item)} in stock</span></button></li>)}</ul>}
          </>}
          {panel.mode === 'search' && quickFilter !== 'Items' && <>
            <h3>Spaces</h3>
            {quickSpaces.length === 0 ? <p className="empty">{quickTerm ? 'No matching spaces.' : 'No spaces yet.'}</p>
              : <ul className="rows">{quickSpaces.map((entry) =>
                <li key={entry.id}><button className="row" onClick={() => { close(); showSpace(entry.id); }}>
                  {spacePath(data.spaces, entry.id)}</button></li>)}</ul>}
          </>}
        </div>
      </div> : panel.kind === 'batch' ? <>
        <p className="form-context">{panel.item.name}</p>
        <ul className="rows">{data.lots.filter((lot) => lot.item === panel.item.id)
          .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999')).map((lot) =>
            <li key={lot.id}><button className="row" onClick={() => drill({ kind: 'change', lot, action: panel.action })}>
              <span>{spacePath(data.spaces, lot.space)}</span><span className="meta">{lot.quantity} in stock{lot.expiry ? ` · ${lot.expiry}` : ''}</span>
            </button></li>)}</ul>
      </> : panel.kind === 'item' ? <>
        <div className="actions"><button className="primary" onClick={() => drill({ kind: 'add', item: panel.item, space: panel.location ?? null })}>Restock</button></div>
        <ul className="rows batches">{data.lots.filter((lot) => lot.item === panel.item.id && (panel.location === undefined || lot.space === panel.location)).map((lot) =>
          <li className="batch" key={lot.id}>
            <strong>{lot.quantity} · {spacePath(data.spaces, lot.space)}</strong>
            <span className="meta">{lot.expiry ? `Due ${lot.expiry}` : 'No expiry date recorded'}</span>
            <div className="actions">
              <button onClick={() => drill({ kind: 'change', lot, action: 'Used' })}>Use</button>
              <button onClick={() => drill({ kind: 'change', lot, action: 'Moved' })}>Move</button>
            </div>
          </li>)}</ul>
        {total(panel.item, panel.location) === 0 && <p className="empty">No stock in this item.</p>}
      </> : <form aria-labelledby="dialog-title" onSubmit={save}>
        {panel.kind === 'add' && <>
          {!panel.item && <label>Item name<input name="name" required maxLength={120} value={itemName} onChange={(event) => setItemName(event.target.value)} /></label>}
          {!panel.item && exactMatches.length > 0 && <div className="existing-item">
            <p>Already in your inventory. Restock an existing item or save another item below.</p>
            {exactMatches.map((item) => <button type="button" key={item.id} onClick={() => drill({ ...panel, item })}>
              Restock {item.name}</button>)}
          </div>}
          <label>Quantity<input name="quantity" type="number" inputMode="numeric" min={1} step={1} defaultValue={1} required /></label>
          <SpacePicker spaces={data.spaces} initial={panel.space} />
          <label>Expiry date<input name="expiry" type="date" /></label>
          {!panel.item && <details><summary>More options</summary><label>Low-stock threshold<input name="minimum" type="number" min={0} step={1} defaultValue={0} /></label></details>}
        </>}
        {panel.kind === 'space' && <>
          <p className="form-context">{panel.parent === null ? 'Location: Top level' : `Inside: ${spacePath(data.spaces, panel.parent)}`}</p>
          <label>Space name<input name="name" required maxLength={120} /></label>
        </>}
        {panel.kind === 'change' && <>
          <label>Quantity<input name="quantity" type="number" inputMode="numeric" min={1} max={panel.lot.quantity} step={1} defaultValue={1} required /></label>
          {panel.action === 'Moved' && <SpacePicker spaces={data.spaces} initial={panel.lot.space} excluded={panel.lot.space} />}
        </>}
        {panel.kind === 'restore' && <p>Replace this browser’s inventory with {panel.data.items.length} items, {panel.data.spaces.length} spaces, and {panel.data.lots.length} stock batches? A backup of the current inventory will be saved on this device.</p>}
        {formError && <p role="alert" className="error">{formError}</p>}
        <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : panel.kind === 'restore' ? 'Replace inventory' : panel.kind === 'add' && !panel.item && exactMatches.length > 0 ? 'Save as new item' : 'Save'}</button></div>
      </form>}
    </Dialog>}
  </IonApp>;
}

createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(console.error);
}
