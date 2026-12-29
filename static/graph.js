// 옵시디언식 그래프. 기본값은 graph.json, 보는 사람이 바꾼 값은 그 브라우저에만 저장된다.
;(() => {
  const D3 = "https://cdn.jsdelivr.net/npm/d3@7.9.2/dist/d3.min.js"
  const D3_HASH = "sha384-LxfWGZyh6PaLjBRPf7NWiEYs9Mn0UQ6ZmqbLLZhxlOBBNWF2a2K0Pfc5efkrNnhQ"
  const KEY = "graph-settings"
  const COLORS = ["#4a90d9", "#e08a1e", "#3f9f78", "#c2556b", "#7d6bd0"]
  const SECTIONS = [
    ["필터", [
      ["search", "검색", "text"],
      ["tags", "태그", "check"],
      ["orphans", "연결 없는 글", "check"],
      ["depth", "연결 깊이", "range", 1, 5, 1],
    ]],
    ["그룹", "groups"],
    ["표시", [
      ["arrows", "화살표", "check"],
      ["textFade", "글자 보이기", "range", -3, 3, 0.1],
      ["nodeSize", "점 크기", "range", 0.3, 4, 0.1],
      ["linkThickness", "선 굵기", "range", 0.3, 5, 0.1],
    ]],
    ["힘", [
      ["center", "중심으로 모으기", "range", 0, 1, 0.01],
      ["repel", "서로 밀어내기", "range", 0, 20, 0.5],
      ["linkForce", "링크로 당기기", "range", 0, 1, 0.01],
      ["linkDistance", "링크 거리", "range", 30, 300, 5],
    ]],
  ]
  const ICONS = {
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M4.9 4.9l2.9 2.9M16.2 16.2l2.9 2.9M2 12h4M18 12h4M4.9 19.1l2.9-2.9M16.2 7.8l2.9-2.9"/>',
    expand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
  }
  const live = new Set()
  let ready, defaults, settings, dialog

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children)
    return node
  }
  const icon = (name, label, onclick) => {
    const button = el("button", { type: "button", className: "graph-button", onclick })
    button.setAttribute("aria-label", label)
    button.title = label
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`
    return button
  }
  const short = (slug) => decodeURI(slug).replace(/^\/+|\/+$/g, "").replace(/(^|\/)index$/, "") || "index"
  const copyOf = (value) => JSON.parse(JSON.stringify(value))

  function load() {
    ready ??= Promise.all([
      fetchData,
      fetch("/static/graph.json").then((r) => (r.ok ? r.json() : {})),
      window.d3 || new Promise((resolve, reject) => {
        document.head.append(el("script", { src: D3, integrity: D3_HASH, crossOrigin: "anonymous", onload: resolve, onerror: () => reject(new Error("d3")) }))
      }),
    ]).then(([index, base]) => {
      defaults = base
      let saved = {}
      try {
        saved = JSON.parse(localStorage.getItem(KEY)) ?? {}
      } catch {}
      settings = { ...copyOf(defaults), ...saved }
      const pages = new Map()
      for (const [slug, page] of Object.entries(index.content ?? index)) {
        if (slug.startsWith("tags/")) continue
        pages.set(short(slug), { slug, title: page.title, tags: page.tags ?? [], links: page.links ?? [], body: page.content ?? "" })
      }
      return pages
    })
    ready.catch(() => (ready = undefined))
    return ready
  }

  function save() {
    const changed = Object.entries(settings).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(defaults[k]))
    try {
      changed.length ? localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(changed))) : localStorage.removeItem(KEY)
    } catch {}
  }

  // 옵시디언 검색 문법 일부: tag:#이름, path:폴더, file:이름, "문장", -제외, OR
  function matcher(query) {
    const any = query.trim().split(/\s+OR\s+/).map((part) =>
      [...part.matchAll(/(-?)(?:(tag|path|file):)?(?:"([^"]+)"|(\S+))/gi)].map((m) => ({
        not: Boolean(m[1]), key: (m[2] ?? "").toLowerCase(), text: (m[3] ?? m[4]).toLowerCase(),
      })))
    return (node) => any.some((terms) => terms.length && terms.every(({ not, key, text }) => {
      const title = node.title.toLowerCase()
      const path = node.id.toLowerCase()
      const tag = text.replace(/^#/, "")
      const hit = key === "tag" ? node.tags.some((t) => t.toLowerCase() === tag || t.toLowerCase().startsWith(tag + "/"))
        : key === "path" ? path.includes(text)
        : key === "file" ? title.includes(text) || path.split("/").pop().includes(text)
        : title.includes(text) || path.includes(text) || node.body.toLowerCase().includes(text)
      return hit !== not
    }))
  }

  function collect(pages, current) {
    const nodes = new Map()
    const edges = new Map()
    const join = (a, b) => a !== b && edges.set(a + "\n" + b, { source: a, target: b })
    for (const [id, page] of pages) nodes.set(id, { id, title: page.title, tags: page.tags, body: page.body, url: "/" + page.slug.replace(/(^|\/)index$/, "$1") })
    if (settings.search.trim()) {
      const keep = matcher(settings.search)
      for (const [id, node] of nodes) if (!keep(node)) nodes.delete(id)
    }
    for (const [id, page] of pages) {
      if (!nodes.has(id)) continue
      for (const link of page.links) if (nodes.has(short(link))) join(id, short(link))
      if (!settings.tags) continue
      for (const tag of page.tags) {
        const key = "tags/" + tag
        if (!nodes.has(key)) nodes.set(key, { id: key, title: "#" + tag, tags: [tag], body: "", tag: true, url: "/" + key })
        join(id, key)
      }
    }
    const near = new Map([...nodes.keys()].map((id) => [id, new Set()]))
    for (const { source, target } of edges.values()) {
      near.get(source).add(target)
      near.get(target).add(source)
    }
    let keep = new Set(nodes.keys())
    if (current !== undefined) {
      keep = new Set(nodes.has(current) ? [current] : [])
      let edge = [...keep]
      for (let i = 0; i < settings.depth; i++) {
        edge = edge.flatMap((id) => [...near.get(id)]).filter((id) => !keep.has(id) && keep.add(id))
      }
    } else if (!settings.orphans) {
      keep = new Set([...keep].filter((id) => near.get(id).size))
    }
    return {
      nodes: [...keep].map((id) => ({ ...nodes.get(id), degree: near.get(id).size })),
      links: [...edges.values()].filter((l) => keep.has(l.source) && keep.has(l.target)).map((l) => ({ ...l })),
      near,
    }
  }

  function createGraph(box, pages, current, inPage) {
    const canvas = el("canvas")
    canvas.setAttribute("role", "img")
    canvas.setAttribute("aria-label", "글과 태그의 연결 그래프")
    const empty = el("p", { className: "graph-empty", textContent: "보여줄 글이 없습니다. 필터를 바꿔 보세요.", hidden: true })
    box.append(canvas, empty)
    const ctx = canvas.getContext("2d")
    const here = short(document.body.dataset.slug ?? "")
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    let nodes = [], links = [], near = new Map(), view = d3.zoomIdentity, hover, colors, width = 0, height = 0, frame

    const radius = (n) => (2.5 + Math.sqrt(n.degree)) * 1.3 * settings.nodeSize * (n.id === here ? 1.25 : 1)
    const sim = d3.forceSimulation().force("charge", d3.forceManyBody()).force("link", d3.forceLink().id((n) => n.id))
      .force("x", d3.forceX()).force("y", d3.forceY()).force("collide", d3.forceCollide()).on("tick", () => (fit(), draw()))

    function theme() {
      const css = getComputedStyle(document.documentElement)
      const get = (name) => css.getPropertyValue(name).trim()
      colors = { node: get("--gray"), text: get("--darkgray"), line: get("--lightgray"), back: get("--light"), font: get("--bodyFont") }
      draw()
    }
    function paint() {
      const groups = settings.groups.filter((g) => g.query.trim()).map((g) => ({ color: g.color, match: matcher(g.query) }))
      for (const n of nodes) n.color = groups.find((g) => g.match(n))?.color
      draw()
    }
    function forces() {
      sim.force("charge").strength(-14 * settings.repel)
      sim.force("link").distance(settings.linkDistance).strength(settings.linkForce * 0.5)
      sim.force("x").strength(settings.center * 0.2)
      sim.force("y").strength(settings.center * 0.2)
      sim.force("collide").radius((n) => radius(n) + 2)
      if (still) {
        sim.alpha(1).stop().tick(250)
        fit()
        draw()
      } else sim.alpha(0.5).restart()
    }
    function rebuild() {
      const old = new Map(nodes.map((n) => [n.id, n]))
      const next = collect(pages, current)
      nodes = next.nodes.map((n) => ({ ...n, x: old.get(n.id)?.x, y: old.get(n.id)?.y }))
      for (const n of nodes) if (n.x === undefined) (delete n.x, delete n.y)
      links = next.links
      near = next.near
      hover = undefined
      empty.hidden = nodes.length > 0
      sim.nodes(nodes)
      sim.force("link").links(links)
      paint()
      forces()
    }
    function draw() {
      if (!colors) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const ratio = devicePixelRatio || 1
        const k = view.k
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        ctx.clearRect(0, 0, width, height)
        ctx.translate(width / 2 + view.x, height / 2 + view.y)
        ctx.scale(k, k)
        const lit = (id) => !hover || id === hover.id || near.get(hover.id)?.has(id)
        for (const { source: a, target: b } of links) {
          if (a.x === undefined || b.x === undefined) continue
          const on = hover && (a === hover || b === hover)
          ctx.globalAlpha = hover && !on ? 0.25 : 1
          ctx.strokeStyle = ctx.fillStyle = on ? colors.text : colors.line
          ctx.lineWidth = (1.2 * settings.linkThickness) / k
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
          if (settings.arrows) {
            const angle = Math.atan2(b.y - a.y, b.x - a.x)
            const size = (5 + 2 * settings.linkThickness) / k
            const x = b.x - Math.cos(angle) * (radius(b) + 1), y = b.y - Math.sin(angle) * (radius(b) + 1)
            ctx.fillStyle = on ? colors.text : colors.node
            ctx.beginPath()
            ctx.moveTo(x, y)
            ctx.lineTo(x - size * Math.cos(angle - 0.45), y - size * Math.sin(angle - 0.45))
            ctx.lineTo(x - size * Math.cos(angle + 0.45), y - size * Math.sin(angle + 0.45))
            ctx.fill()
          }
        }
        const fade = Math.min(1, Math.max(0, (Math.log2(k) + settings.textFade + 1.2) / 1.2))
        ctx.lineJoin = "round"
        ctx.textAlign = "center"
        ctx.textBaseline = "top"
        ctx.font = `${12 / k}px ${colors.font}`
        const labels = []
        for (const n of nodes) {
          const r = radius(n)
          ctx.globalAlpha = lit(n.id) ? 1 : 0.2
          ctx.beginPath()
          ctx.arc(n.x, n.y, r, 0, 2 * Math.PI)
          ctx.fillStyle = n.tag && !n.color ? colors.back : n.color ?? (n.id === here ? colors.text : colors.node)
          ctx.fill()
          if (n.tag && !n.color) {
            ctx.strokeStyle = colors.node
            ctx.lineWidth = 1.5
            ctx.stroke()
          }
          labels.push(n)
        }
        // 글자가 겹치면 지금 글, 연결이 많은 글 순서로 하나만 보인다. 가려진 이름은 점에 올리거나 확대하면 나온다.
        const rank = (n) => (n === hover ? 2e6 : n.id === here ? 1e6 : n.degree)
        const taken = []
        for (const n of labels.sort((a, b) => rank(b) - rank(a))) {
          const r = radius(n)
          const alpha = hover ? (lit(n.id) ? 1 : 0) : fade
          if (!alpha) continue
          ctx.globalAlpha = alpha
          ctx.fillStyle = colors.text
          const name = n.title.length > 24 ? n.title.slice(0, 23) + "…" : n.title
          const half = ctx.measureText(name).width / 2 + 3 / k, top = n.y + r + 4 / k, bottom = top + 14 / k
          if (taken.some((t) => n.x - half < t.right && n.x + half > t.left && top < t.bottom && bottom > t.top)) continue
          taken.push({ left: n.x - half, right: n.x + half, top, bottom })
          ctx.lineWidth = 3 / k
          ctx.strokeStyle = colors.back
          ctx.strokeText(name, n.x, n.y + r + 4 / k)
          ctx.fillText(name, n.x, n.y + r + 4 / k)
        }
        ctx.globalAlpha = 1
      })
    }
    function find(event) {
      const rect = canvas.getBoundingClientRect()
      const x = (event.clientX - rect.left - width / 2 - view.x) / view.k
      const y = (event.clientY - rect.top - height / 2 - view.y) / view.k
      let best, gap = Infinity
      for (const n of nodes) {
        const d = Math.hypot(n.x - x, n.y - y) - radius(n)
        if (d < gap) [best, gap] = [n, d]
      }
      return gap < 8 / view.k ? best : undefined
    }
    // 처음 자리를 잡으면 모든 점이 보이도록 맞춘다. 사용자가 움직인 뒤에는 건드리지 않는다.
    let touched = false
    function fit() {
      if (touched || !nodes.length || !width) return
      const [x0, x1] = d3.extent(nodes, (n) => n.x), [y0, y1] = d3.extent(nodes, (n) => n.y)
      const k = Math.min(2.2, (width - 140) / (x1 - x0 + 1), (height - 90) / (y1 - y0 + 1))
      d3.select(canvas).call(zoom.transform, d3.zoomIdentity.translate((-k * (x0 + x1)) / 2, (-k * (y0 + y1)) / 2).scale(k))
    }
    const pointer = (e) => e.touches?.[0] ?? e.changedTouches?.[0] ?? e
    const zoom = d3.zoom().scaleExtent([0.2, 6])
      // 본문을 읽으며 스크롤할 때 그래프가 휠을 가로채지 않게, 작은 그래프는 Ctrl/⌘+휠로만 확대한다
      .filter((e) => (e.type === "wheel" ? !inPage || e.ctrlKey || e.metaKey : !e.button && !(e.touches?.length === 1 && inPage)))
      .on("zoom", (e) => ((touched ||= Boolean(e.sourceEvent)), (view = e.transform), draw()))
    const drag = d3.drag().container(canvas)
      .filter((e) => !e.button)
      .subject((e) => {
        const n = find(pointer(e.sourceEvent))
        return n && { n, x: view.applyX(n.x), y: view.applyY(n.y) }
      })
      .on("start", (e) => (e.subject.moved = 0))
      .on("drag", (e) => {
        const { n } = e.subject
        touched = true
        if (++e.subject.moved === 1 && !still) sim.alphaTarget(0.25).restart()
        n.fx = view.invertX(e.x)
        n.fy = view.invertY(e.y)
        if (still) (n.x = n.fx, n.y = n.fy, draw())
      })
      .on("end", (e) => {
        const { n, moved } = e.subject
        sim.alphaTarget(0)
        n.fx = n.fy = null
        if (moved < 3) go(n)
      })
    function go(n) {
      if (dialog?.open) dialog.close()
      const url = new URL(n.url, location.origin)
      window.spaNavigate ? window.spaNavigate(url) : location.assign(url)
    }
    d3.select(canvas).call(drag).call(zoom).on("dblclick.zoom", null)
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return
      const n = find(e)
      if (n !== hover) ((hover = n), draw())
      canvas.style.cursor = n ? "pointer" : "grab"
    })
    canvas.addEventListener("pointerleave", () => ((hover = undefined), draw()))
    const resize = new ResizeObserver(() => {
      width = box.clientWidth
      height = box.clientHeight
      canvas.width = width * (devicePixelRatio || 1)
      canvas.height = height * (devicePixelRatio || 1)
      draw()
    })
    resize.observe(box)
    theme()
    rebuild()
    const graph = {
      theme,
      update(key) {
        if (key === "groups") paint()
        else if (["center", "repel", "linkForce", "linkDistance"].includes(key)) forces()
        else if (["arrows", "textFade", "linkThickness"].includes(key)) draw()
        else if (key === "nodeSize") forces()
        else rebuild()
      },
      destroy() {
        sim.stop()
        resize.disconnect()
        cancelAnimationFrame(frame)
        live.delete(graph)
      },
    }
    live.add(graph)
    return graph
  }

  function set(key, value) {
    settings[key] = value
    save()
    for (const graph of live) graph.update(key)
  }

  function panel(whole) {
    const root = el("div", { className: "graph-panel" })
    const fill = (openSections = new Set(["필터"])) => {
      root.replaceChildren(...SECTIONS.map(([name, rows]) => {
        const body = rows === "groups" ? groupRows() : rows.filter(([key]) => key !== (whole ? "depth" : "orphans")).map(row)
        return el("details", { open: openSections.has(name) }, el("summary", { textContent: name }), ...body)
      }), el("div", { className: "graph-actions" },
        el("button", { type: "button", textContent: "기본값으로", onclick: () => {
          settings = copyOf(defaults)
          save()
          for (const graph of live) graph.update("reset")
          fill(opened())
        } }),
        el("button", { type: "button", textContent: "설정 복사", onclick: async (e) => {
          const button = e.currentTarget
          try {
            await navigator.clipboard.writeText(JSON.stringify(settings, null, 2) + "\n")
            button.textContent = "복사했습니다"
          } catch {
            button.textContent = "복사하지 못했습니다"
          }
          setTimeout(() => (button.textContent = "설정 복사"), 1500)
        } })))
    }
    const opened = () => new Set([...root.querySelectorAll("details[open] > summary")].map((s) => s.textContent))
    const row = ([key, name, type, min, max, step]) => {
      const input = el("input", { type: { check: "checkbox", text: "search" }[type] ?? type })
      if (type === "check") input.checked = settings[key]
      else {
        if (type === "range") Object.assign(input, { min, max, step })
        else input.placeholder = "tag:#jepa"
        input.value = settings[key]
      }
      input.addEventListener("input", () => set(key, type === "check" ? input.checked : type === "range" ? Number(input.value) : input.value))
      return el("label", { className: "graph-row graph-" + type }, el("span", { textContent: name }), input)
    }
    const groupRows = () => {
      const list = el("div")
      const change = () => set("groups", settings.groups)
      const show = () => list.replaceChildren(...settings.groups.map((group, i) => {
        const query = el("input", { type: "text", value: group.query, placeholder: "tag:#jepa, path:papers", oninput: () => ((group.query = query.value), change()) })
        query.setAttribute("aria-label", `그룹 ${i + 1} 조건`)
        const color = el("input", { type: "color", value: group.color, oninput: () => ((group.color = color.value), change()) })
        color.setAttribute("aria-label", `그룹 ${i + 1} 색`)
        return el("div", { className: "graph-group" }, query, color, icon("close", "그룹 삭제", () => {
          settings.groups.splice(i, 1)
          change()
          show()
        }))
      }))
      show()
      return [list, el("button", { type: "button", className: "graph-add", textContent: "새 그룹", onclick: () => {
        settings.groups.push({ query: "", color: COLORS[settings.groups.length % COLORS.length] })
        change()
        show()
        list.lastElementChild.querySelector("input").focus()
      } })]
    }
    fill()
    return root
  }

  function surface(pages, whole, extra, inPage = false) {
    const box = el("div", { className: "graph-box" })
    const controls = panel(whole)
    controls.hidden = true
    const toggle = icon("settings", "그래프 설정", () => {
      controls.hidden = !controls.hidden
      toggle.setAttribute("aria-expanded", String(!controls.hidden))
    })
    toggle.setAttribute("aria-expanded", "false")
    const stage = el("div", { className: "graph-stage" }, box, el("div", { className: "graph-buttons" }, toggle, extra))
    return { parts: [stage, controls], start: () => createGraph(box, pages, whole ? undefined : short(document.body.dataset.slug ?? ""), inPage) }
  }

  async function openWhole() {
    if (dialog?.open) return dialog.close()
    const pages = await load()
    dialog = el("dialog", { className: "graph-dialog" })
    dialog.setAttribute("aria-label", "전체 그래프")
    const { parts, start } = surface(pages, true, icon("close", "닫기", () => dialog.close()))
    dialog.append(...parts)
    document.body.append(dialog)
    dialog.showModal()
    const graph = start()
    dialog.addEventListener("close", (e) => {
      graph.destroy()
      e.target.remove()
      mount()
    })
  }

  let small, watch
  function mount() {
    small?.destroy()
    small = undefined
    watch?.disconnect()
    const view = document.querySelector(".graph-view")
    if (!view) return
    const hole = view.querySelector(".graph-hole")
    watch = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return
      watch.disconnect()
      try {
        const pages = await load()
        if (!hole.isConnected) return
        const { parts, start } = surface(pages, document.body.dataset.slug === "index", icon("expand", "전체 그래프", openWhole), true)
        hole.replaceChildren(...parts)
        small = start()
      } catch (error) {
        console.error("[graph]", error)
        hole.textContent = "그래프를 불러오지 못했습니다."
      }
    }, { rootMargin: "200px" })
    watch.observe(view)
  }

  document.addEventListener("nav", () => {
    if (dialog?.open) dialog.close()
    else mount()
  })
  document.addEventListener("themechange", () => setTimeout(() => live.forEach((graph) => graph.theme())))
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "g") {
      e.preventDefault()
      openWhole()
    }
  })
})()
