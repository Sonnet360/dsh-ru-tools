/**
 * dsh-ru-tools client side.
 *
 * Adds a compact "РУ" button to the composer row and a floating toolbox:
 *   1. Раскладка — переводит текст, набранный в неправильной раскладке (en↔ru).
 *   2. Орфография — проверяет текст через хост-роут /ru-tools/spell
 *      (бесплатный Yandex Speller, без ключей).
 *   3. Транслит — переводит кириллицу в латиницу и обратно.
 *
 * The panel portals to document.body because the composer card would clip a
 * fixed overlay (the slot docs explicitly recommend a body portal for this).
 */
window.__ModuleLoader__.load({
  id: 'dsh-ru-tools',
  factory(require) {
    const React = require('react')
    // react-dom may be missing in a stripped runtime: fall back to inline rendering.
    let createPortal = null
    try {
      const reactDom = require('react-dom')
      if (reactDom && typeof reactDom.createPortal === 'function') createPortal = reactDom.createPortal
    } catch {
      createPortal = null
    }
    const h = React.createElement

    const EN_TO_RU = {
      q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з',
      '[': 'х', ']': 'ъ', a: 'ф', s: 'ы', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о',
      k: 'л', l: 'д', ';': 'ж', "'": 'э', z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и',
      n: 'т', m: 'ь', ',': 'б', '.': 'ю', '/': '.', '`': 'ё',
      Q: 'Й', W: 'Ц', E: 'У', R: 'К', T: 'Е', Y: 'Н', U: 'Г', I: 'Ш', O: 'Щ', P: 'З',
      '{': 'Х', '}': 'Ъ', A: 'Ф', S: 'Ы', D: 'В', F: 'А', G: 'П', H: 'Р', J: 'О',
      K: 'Л', L: 'Д', ':': 'Ж', '"': 'Э', Z: 'Я', X: 'Ч', C: 'С', V: 'М', B: 'И',
      N: 'Т', M: 'Ь', '<': 'Б', '>': 'Ю', '?': ',', '~': 'Ё',
    }

    const RU_TO_EN = (() => {
      const map = {}
      for (const [en, ru] of Object.entries(EN_TO_RU)) {
        if (map[ru] === undefined) map[ru] = en
      }
      return map
    })()

    const TRANSLIT_RU_TO_LAT = [
      ['а', 'a'], ['б', 'b'], ['в', 'v'], ['г', 'g'], ['д', 'd'], ['е', 'e'],
      ['ё', 'e'], ['ж', 'zh'], ['з', 'z'], ['и', 'i'], ['й', 'y'], ['к', 'k'],
      ['л', 'l'], ['м', 'm'], ['н', 'n'], ['о', 'o'], ['п', 'p'], ['р', 'r'],
      ['с', 's'], ['т', 't'], ['у', 'u'], ['ф', 'f'], ['х', 'kh'], ['ц', 'ts'],
      ['ч', 'ch'], ['ш', 'sh'], ['щ', 'shch'], ['ъ', ''], ['ы', 'y'], ['ь', ''],
      ['э', 'e'], ['ю', 'yu'], ['я', 'ya'],
    ]

    const TRANSLIT_LAT_TO_RU = [
      ['shch', 'щ'], ['sch', 'щ'], ['zh', 'ж'], ['kh', 'х'], ['ts', 'ц'],
      ['ch', 'ч'], ['sh', 'ш'], ['yu', 'ю'], ['ya', 'я'], ['yo', 'ё'],
      ['ye', 'е'], ['a', 'а'], ['b', 'б'], ['v', 'в'], ['g', 'г'], ['d', 'д'],
      ['e', 'е'], ['z', 'з'], ['i', 'и'], ['y', 'й'], ['k', 'к'], ['l', 'л'],
      ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['r', 'р'], ['s', 'с'],
      ['t', 'т'], ['u', 'у'], ['f', 'ф'], ['h', 'х'], ['c', 'ц'], ['j', 'дж'],
    ]

    const VOWELS = new Set('аеёиоуыэюяАЕЁИОУЫЭЮЯ')

    function mapText(text, map) {
      let out = ''
      for (const char of text) out += map[char] ?? char
      return out
    }

    function translit(text, table, reverse) {
      const lower = reverse ? text.toLowerCase() : text
      if (!reverse) {
        let out = ''
        for (const char of text) {
          const lowerChar = char.toLowerCase()
          const found = table.find(([from]) => from === lowerChar)
          if (!found) {
            out += char
            continue
          }
          const mapped = found[1]
          out += char === lowerChar ? mapped : mapped.charAt(0).toUpperCase() + mapped.slice(1)
        }
        return out
      }
      let out = ''
      let i = 0
      while (i < lower.length) {
        let matched = false
        for (const [from, to] of table) {
          if (lower.startsWith(from, i)) {
            out += to
            i += from.length
            matched = true
            break
          }
        }
        if (!matched) {
          out += text[i]
          i += 1
        }
      }
      return out
    }

    function countChars(text) {
      let latin = 0
      let cyrillic = 0
      for (const char of text) {
        if (/[A-Za-z]/.test(char)) latin += 1
        else if (/[А-Яа-яЁё]/.test(char)) cyrillic += 1
      }
      return { latin, cyrillic }
    }

    /** Returns { dir: 'en->ru' | 'ru->en' | null, text } for the smart layout guess. */
    function guessLayout(text) {
      const { latin, cyrillic } = countChars(text)
      if (!latin && !cyrillic) return { dir: null, text: '' }
      const layouts = []
      if (latin > cyrillic) {
        const converted = mapText(text, EN_TO_RU)
        let vowels = 0
        for (const char of converted) if (VOWELS.has(char)) vowels += 1
        layouts.push({
          dir: 'en->ru',
          text: converted,
          score: vowels / Math.max(1, converted.replace(/[^А-Яа-яЁё]/g, '').length),
        })
        const back = mapText(text, RU_TO_EN)
        layouts.push({ dir: 'ru->en', text: back, score: 0 })
      } else {
        const converted = mapText(text, RU_TO_EN)
        layouts.push({ dir: 'ru->en', text: converted, score: 0.5 })
        const back = mapText(text, EN_TO_RU)
        let vowels = 0
        for (const char of back) if (VOWELS.has(char)) vowels += 1
        layouts.push({
          dir: 'en->ru',
          text: back,
          score: vowels / Math.max(1, back.replace(/[^А-Яа-яЁё]/g, '').length),
        })
      }
      const best = layouts.sort((a, b) => b.score - a.score)[0]
      return best
    }

    const styles = {
      button: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '30px',
        minWidth: '34px',
        padding: '0 8px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35))',
        background: 'transparent',
        color: 'inherit',
        font: '600 12px/1 inherit',
        letterSpacing: '.02em',
        cursor: 'pointer',
      },
      panel: {
        position: 'fixed',
        right: '18px',
        bottom: '88px',
        width: '392px',
        maxWidth: 'calc(100vw - 36px)',
        maxHeight: 'min(72vh, 560px)',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '14px',
        borderRadius: '14px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35))',
        background: 'var(--dsw-alias-bg-l1, #ffffff)',
        color: 'var(--dsw-alias-label-primary, #1a1a1a)',
        boxShadow: '0 18px 48px rgba(0,0,0,.22)',
        zIndex: 2147483000,
        font: '13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif',
      },
      head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' },
      title: { font: '600 13px/1.2 inherit', letterSpacing: '.01em' },
      close: {
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        opacity: 0.6,
        cursor: 'pointer',
        fontSize: '16px',
        lineHeight: 1,
        padding: '2px 4px',
      },
      tabs: { display: 'flex', gap: '6px', flexWrap: 'wrap' },
      tab: (active) => ({
        padding: '5px 10px',
        borderRadius: '999px',
        border: '1px solid ' + (active ? 'transparent' : 'var(--dsw-alias-border-l2, rgba(128,128,128,.35))'),
        background: active ? 'var(--dsw-alias-accent-primary, #3b6cff)' : 'transparent',
        color: active ? '#fff' : 'inherit',
        font: '600 12px/1 inherit',
        cursor: 'pointer',
      }),
      area: {
        width: '100%',
        minHeight: '120px',
        resize: 'vertical',
        padding: '10px',
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35))',
        background: 'transparent',
        color: 'inherit',
        font: '13px/1.5 inherit',
        outline: 'none',
      },
      row: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' },
      action: (primary) => ({
        padding: '6px 11px',
        borderRadius: '8px',
        border: '1px solid ' + (primary ? 'transparent' : 'var(--dsw-alias-border-l2, rgba(128,128,128,.35))'),
        background: primary ? 'var(--dsw-alias-accent-primary, #3b6cff)' : 'transparent',
        color: primary ? '#fff' : 'inherit',
        font: '600 12px/1 inherit',
        cursor: 'pointer',
      }),
      hint: { opacity: 0.65, fontSize: '12px' },
      note: { opacity: 0.8, fontSize: '12px' },
      errorList: { display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto', maxHeight: '180px' },
      errorRow: {
        display: 'flex',
        gap: '6px',
        alignItems: 'center',
        flexWrap: 'wrap',
        padding: '6px 8px',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-l2, rgba(128,128,128,.1))',
      },
      bad: { color: 'var(--dsw-alias-state-error-primary, #d33)', fontWeight: 600 },
      fix: {
        padding: '2px 8px',
        borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35))',
        background: 'transparent',
        color: 'inherit',
        font: '500 12px/1.6 inherit',
        cursor: 'pointer',
      },
    }

    const COPY = {
      button: 'Инструменты для русского текста',
      title: 'Русский текст',
      close: 'Закрыть',
      tabs: { layout: 'Раскладка', spell: 'Орфография', translit: 'Транслит' },
      placeholder: 'Вставьте или наберите текст…',
      toRu: 'в русскую раскладку',
      toEn: 'в английскую',
      guess: (dir) => (dir === 'en->ru' ? 'Похоже, набрано в английской раскладке.' : 'Похоже, набрано в русской раскладке.'),
      applyGuess: 'Исправить',
      spell: 'Проверить',
      checking: 'Проверяю…',
      clean: 'Ошибок не найдено.',
      failed: 'Не удалось проверить: ',
      noErrors: 'Замечаний нет.',
      copy: 'Копировать',
      copied: 'Скопировано',
      clear: 'Очистить',
      translitToLat: 'Кириллица → латиница',
      translitToRu: 'Латиница → кириллица',
    }

    function RuToolsButton() {
      const [open, setOpen] = React.useState(false)
      return h(
        React.Fragment,
        null,
        h('button', {
          type: 'button',
          style: styles.button,
          title: COPY.button,
          'aria-label': COPY.button,
          onClick: () => setOpen((value) => !value),
        }, 'РУ'),
        open ? h(Toolbox, { onClose: () => setOpen(false) }) : null,
      )
    }

    function Toolbox(props) {
      const [tab, setTab] = React.useState('layout')
      const [text, setText] = React.useState('')
      const [errors, setErrors] = React.useState([])
      const [busy, setBusy] = React.useState(false)
      const [status, setStatus] = React.useState('')
      const [copied, setCopied] = React.useState(false)

      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') props.onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [props.onClose])

      const guess = React.useMemo(() => guessLayout(text), [text])

      const copyText = async (value) => {
        try {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        } catch {
          setStatus('Не удалось скопировать')
        }
      }

      const check = async () => {
        if (!text.trim()) return
        setBusy(true)
        setStatus('')
        try {
          const response = await fetch('/ru-tools/spell?text=' + encodeURIComponent(text))
          const payload = await response.json()
          if (!response.ok) throw new Error(payload?.error ?? response.status)
          setErrors(Array.isArray(payload?.errors) ? payload.errors : [])
          setStatus(Array.isArray(payload?.errors) && payload.errors.length ? '' : COPY.clean)
        } catch (error) {
          setErrors([])
          setStatus(COPY.failed + String(error?.message ?? error))
        } finally {
          setBusy(false)
        }
      }

      const applySuggestion = (error, suggestion) => {
        const next = text.slice(0, error.pos) + suggestion + text.slice(error.pos + error.len)
        setText(next)
        setErrors([])
        setStatus('')
      }

      const renderBody = () => {
        if (tab === 'layout') {
          return h(
            React.Fragment,
            null,
            h('div', { style: styles.hint }, 'Текст, набранный не в той раскладке, превращается обратно в читаемый.'),
            h('textarea', {
              style: styles.area,
              value: text,
              placeholder: COPY.placeholder,
              spellCheck: false,
              onChange: (event) => { setText(event.target.value); setStatus('') },
            }),
            h(
              'div',
              { style: styles.row },
              h('button', {
                type: 'button',
                style: styles.action(true),
                disabled: !guess.dir,
                onClick: () => { setText(guess.text); setStatus('') },
              }, guess.dir === 'ru->en' ? COPY.toEn : COPY.toRu),
              h('button', { type: 'button', style: styles.action(false), onClick: () => setText(mapText(text, EN_TO_RU)) }, 'en → ru'),
              h('button', { type: 'button', style: styles.action(false), onClick: () => setText(mapText(text, RU_TO_EN)) }, 'ru → en'),
              h('button', { type: 'button', style: styles.action(false), onClick: () => copyText(text) }, copied ? COPY.copied : COPY.copy),
              h('button', { type: 'button', style: styles.action(false), onClick: () => { setText(''); setStatus('') } }, COPY.clear),
            ),
            guess.dir ? h('div', { style: styles.note }, COPY.guess(guess.dir) + ' ' + guess.text.slice(0, 120)) : null,
          )
        }
        if (tab === 'spell') {
          return h(
            React.Fragment,
            null,
            h('div', { style: styles.hint }, 'Орфография через бесплатный сервис Яндекса — ключи не нужны.'),
            h('textarea', {
              style: styles.area,
              value: text,
              placeholder: COPY.placeholder,
              spellCheck: false,
              onChange: (event) => { setText(event.target.value); setErrors([]); setStatus('') },
            }),
            h(
              'div',
              { style: styles.row },
              h('button', { type: 'button', style: styles.action(true), disabled: busy, onClick: check }, busy ? COPY.checking : COPY.spell),
              h('button', { type: 'button', style: styles.action(false), onClick: () => copyText(text) }, copied ? COPY.copied : COPY.copy),
              status ? h('span', { style: styles.note }, status) : null,
            ),
            errors.length
              ? h(
                'div',
                { style: styles.errorList },
                errors.map((error, index) => h(
                  'div',
                  { key: index, style: styles.errorRow },
                  h('span', { style: styles.bad }, error.word),
                  error.suggestions.length
                    ? error.suggestions.slice(0, 4).map((suggestion, suggestionIndex) =>
                      h('button', {
                        key: suggestionIndex,
                        type: 'button',
                        style: styles.fix,
                        onClick: () => applySuggestion(error, suggestion),
                      }, suggestion))
                    : h('span', { style: styles.note }, 'нет вариантов'),
                )),
              )
              : null,
          )
        }
        return h(
          React.Fragment,
          null,
          h('div', { style: styles.hint }, 'ГОСТ-подобный транслит в обе стороны.'),
          h('textarea', {
            style: styles.area,
            value: text,
            placeholder: COPY.placeholder,
            spellCheck: false,
            onChange: (event) => { setText(event.target.value); setStatus('') },
          }),
          h(
            'div',
            { style: styles.row },
            h('button', { type: 'button', style: styles.action(true), onClick: () => setText(translit(text, TRANSLIT_RU_TO_LAT, false)) }, COPY.translitToLat),
            h('button', { type: 'button', style: styles.action(false), onClick: () => setText(translit(text, TRANSLIT_LAT_TO_RU, true)) }, COPY.translitToRu),
            h('button', { type: 'button', style: styles.action(false), onClick: () => copyText(text) }, copied ? COPY.copied : COPY.copy),
            h('button', { type: 'button', style: styles.action(false), onClick: () => { setText(''); setStatus('') } }, COPY.clear),
          ),
        )
      }

      const panel = h(
          'div',
          { style: styles.panel, role: 'dialog', 'aria-label': COPY.title },
          h(
            'div',
            { style: styles.head },
            h('div', { style: styles.title }, COPY.title),
            h('button', { type: 'button', style: styles.close, 'aria-label': COPY.close, onClick: props.onClose }, '×'),
          ),
          h(
            'div',
            { style: styles.tabs },
            h('button', { type: 'button', style: styles.tab(tab === 'layout'), onClick: () => setTab('layout') }, COPY.tabs.layout),
            h('button', { type: 'button', style: styles.tab(tab === 'spell'), onClick: () => setTab('spell') }, COPY.tabs.spell),
            h('button', { type: 'button', style: styles.tab(tab === 'translit'), onClick: () => setTab('translit') }, COPY.tabs.translit),
          ),
          renderBody(),
        )
      return createPortal ? createPortal(panel, document.body) : panel
    }

    const inject = ['slots']

    function apply(ctx) {
      ctx.slots.inject('conversation.input.right', () =>
        ctx.slots.register(
          { name: 'conversation.input.right', id: 'ru-tools', order: 40 },
          RuToolsButton,
        ),
      )
    }

    return { inject, apply }
  },
})
