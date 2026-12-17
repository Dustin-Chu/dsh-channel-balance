window.__ModuleLoader__.load({
  id: 'dsh-channel-balance',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect } = React

    const LOOMY_API = '/__loomy__/balance'
    const OFM_API = '/__ofm__/balance'
    const REFRESH_MS = 30_000
    const fmt = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('zh-CN'))
    // Badge text shows the compact form (27K / 1.5M / 88) to keep the toolbar
    // chip narrow; hovering (the tooltip) shows the full precision number.
    const abbrev = (n) => {
      if (n === null || n === undefined || !Number.isFinite(n)) return '—'
      const whole = Math.round(n)
      if (Math.abs(whole) >= 1_000_000) return `${(whole / 1_000_000).toFixed(whole >= 10_000_000 ? 0 : 1)}M`
      if (Math.abs(whole) >= 1000) return `${(whole / 1000).toFixed(whole >= 10_000 ? 0 : 1)}K`
      const rounded = Math.round(n * 10) / 10
      return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
    }

    // Pure data helpers — NOT hooks. DSH's client-side `modelSelection`
    // projection stores the current choice under `next` and the last
    // request's choice under `lastUsed` (mirrors dsh-connect-workbuddy and
    // the community OFM balance plugin). Keeping these out of the hook path
    // avoids hook-order churn that used to dislocate sibling toolbar slots.
    function providerOf(projection) {
      const sel = projection && (projection.next ?? projection.lastUsed)
      const provider = sel && sel.provider
      return typeof provider === 'string' ? provider : ''
    }

    // Channel table mirrored from the host. Only these provider ids are OFM
    // channels; anything else (workbuddy, deepseek, ...) shows no OFM chip.
    const OFM = {
      lobsterai: { name: 'LobsterAI', unit: '积分' },
      qoder: { name: 'Qoder', unit: '积分' },
      qodercn: { name: 'Qoder 中国版', unit: '积分' },
      trae: { name: 'TRAE', unit: '积分' },
      cline: { name: 'Cline', unit: 'USD' },
      loomy: { name: 'Loomy', unit: '积分' },
      raccoon: { name: 'Raccoon', unit: '积分' },
      minimax: { name: 'MiniMax Code', unit: '积分' },
      zcode: { name: 'ZCode', unit: 'Token' },
      gemini: { name: 'Gemini', unit: '配额' },
    }

    function BalanceBadge(props) {
      // The hook must be called unconditionally at the top level — never
      // inside a try/catch, nested helper, or conditional. A shifting hook
      // count corrupts the shared slot tree and dislocates toolbar slots.
      const { useProjection } = props || {}
      const projection = useProjection === void 0 ? void 0 : useProjection('modelSelection')
      const provider = providerOf(projection)
      const ofmChannel = Object.prototype.hasOwnProperty.call(OFM, provider) ? OFM[provider] : null
      const isLoomy = provider.toLowerCase().includes('loomy')
      const visible = ofmChannel !== null || isLoomy

      const [snapshot, setSnapshot] = useState(null)   // OFM snapshot
      const [loomy, setLoomy] = useState(null)          // standalone loomy fallback

      useEffect(() => {
        if (!visible) {
          setSnapshot(null)
          setLoomy(null)
          return
        }
        let alive = true

        const loadOfm = async () => {
          try {
            const res = await fetch(OFM_API, { cache: 'no-store' })
            const body = await res.json()
            if (alive) setSnapshot(body)
          } catch {
            if (alive) setSnapshot({ ok: false })
          }
        }
        const loadLoomy = async () => {
          try {
            const res = await fetch(LOOMY_API, { cache: 'no-store' })
            const body = await res.json()
            if (alive) setLoomy(body)
          } catch {
            if (alive) setLoomy({ ok: false })
          }
        }

        // OFM channel: query the shared snapshot and follow this channel.
        // Loomy provider but not an OFM channel: standalone loomy API.
        if (ofmChannel) loadOfm()
        else if (isLoomy) loadLoomy()

        const timer = setInterval(() => { if (ofmChannel) loadOfm(); else if (isLoomy) loadLoomy() }, REFRESH_MS)
        return () => { alive = false; clearInterval(timer) }
        // All deps are primitives — no object identity churn.
      }, [visible, provider, isLoomy])

      if (!visible) return null

      let text
      let title

      if (ofmChannel) {
        const name = ofmChannel.name
        const unit = ofmChannel.unit
        const channels = snapshot && Array.isArray(snapshot.channels) ? snapshot.channels : null
        const row = channels ? channels.find((c) => c && c.id === provider) : null
        if (row && row.state === 'ok') {
          text = `${name} · ${row.amount}`
          title = [
            `${name} 剩余${unit}（精确 ${row.exact}）`,
            `${row.accounts} 个账号合计`,
            row.partial ? '部分账号未返回' : '',
            snapshot.stale ? '（缓存数据，可能已不准）' : '',
          ].filter(Boolean).join('\n')
        } else if (row && row.state === 'empty') {
          // Loomy is also a standalone channel with its own key. If OFM shows
          // it as not signed in but the standalone API has a reading, use that.
          if (provider === 'loomy' && loomy && loomy.ok) {
            text = `Loomy · ${abbrev(loomy.available)}`
            title = [
              `可用总额 ${fmt(loomy.available)}`,
              `长期余额 ${fmt(loomy.balance)}`,
              `今日剩余 ${fmt(loomy.daily)}`,
              '（来自独立 Loomy 凭据）',
            ].filter(Boolean).join('\n')
          } else {
            text = `${name} · 未登录`
            title = '先在 Our Free Model 中登录该渠道'
          }
        } else if (row && (row.state === 'failed' || row.state === 'unknown')) {
          text = `${name} · —`
          title = row.reason ? `余额暂不可用：${row.reason}` : '余额暂不可用，稍后自动重试'
        } else if (snapshot && snapshot.ok === false) {
          text = `${name} · —`
          title = '读不到 Our Free Model 余额，稍后自动重试'
        } else {
          text = `${name} · …`
          title = 'Our Free Model 渠道余额'
        }
      } else if (isLoomy) {
        if (loomy && loomy.ok) {
          text = `LOOMY · ${abbrev(loomy.available)}`
          title = [
            `可用总额 ${fmt(loomy.available)}`,
            `长期余额 ${fmt(loomy.balance)}`,
            `今日剩余 ${fmt(loomy.daily)}`,
          ].filter(Boolean).join('\n')
        } else if (loomy && loomy.ok === false) {
          text = 'LOOMY · —'
          title = '余额暂不可用，稍后自动重试'
        } else {
          text = 'LOOMY · …'
          title = 'Loomy 余额'
        }
      }

      return h('span', {
        title,
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          fontSize: '12px',
          lineHeight: '1',
          color: 'var(--dsw-alias-label-secondary)',
          whiteSpace: 'nowrap',
          padding: '0 2px',
          fontVariantNumeric: 'tabular-nums',
          cursor: 'default',
        },
      }, text)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'channel-balance',
          order: 5,
          label: '渠道余额',
        }, BalanceBadge))
      },
    }
  },
})
