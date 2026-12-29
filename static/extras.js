// 조회수, 링크 복사, 이미지 확대. 페이지를 옮길 때마다 Quartz가 "nav"를 보낸다.
document.addEventListener("nav", () => {
  const views = document.querySelector("img.views")
  if (views && !views.getAttribute("src") && location.host === views.dataset.host) {
    views.addEventListener("load", () => (views.hidden = false), { once: true })
    views.src = views.dataset.src
  }
})

document.addEventListener("click", async (event) => {
  const menu = document.querySelector("details.menu[open]")
  if (menu && !menu.contains(event.target)) menu.open = false
  const copy = event.target.closest(".copy-link")
  if (copy) {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname)
      copy.textContent = "복사했습니다"
    } catch {
      copy.textContent = "복사하지 못했습니다"
    }
    setTimeout(() => (copy.textContent = "링크 복사"), 1500)
    return
  }
  const image = event.target.closest("article img")
  if (!image || image.closest("a, .popover")) return
  const dialog = document.createElement("dialog")
  dialog.className = "zoom"
  const large = new Image()
  large.src = image.currentSrc || image.src
  large.alt = image.alt
  dialog.append(large)
  dialog.addEventListener("click", () => dialog.close())
  dialog.addEventListener("close", () => dialog.remove())
  document.body.append(dialog)
  dialog.showModal()
})

// 댓글 앱(giscus)이 저장소에 설치되기 전에는 오류 문구 대신 아무것도 보이지 않게 한다
window.addEventListener("message", (event) => {
  if (event.origin !== "https://giscus.app") return
  if (String(event.data?.giscus?.error ?? "").includes("not installed")) {
    document.querySelector(".giscus")?.style.setProperty("display", "none")
  }
})

document.addEventListener("keydown", (event) => {
  const menu = document.querySelector("details.menu[open]")
  if (event.key !== "Escape" || !menu) return
  menu.open = false
  menu.querySelector("summary").focus()
})
