import { useEffect, useRef, useState } from "react";
import InfiniteScroll from "react-infinite-scroll-component";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";

/* ---------- API URL Normalizer ---------- */
function normalizeBaseUrl(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  // If it already has http/https, keep it
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, "");
  // If it's like "localhost:5000" or "127.0.0.1:5000" add protocol from current page
  if (/^[\w\.\-]+(:\d+)?(\/|$)/i.test(trimmed)) {
    const proto = window.location.protocol || "http:";
    return `${proto}//${trimmed.replace(/\/+$/, "")}`;
  }
  // If user accidentally passed only a port like ":5000", use current host + that port
  if (/^:\d+/.test(trimmed)) {
    const proto = window.location.protocol || "http:";
    const host = window.location.hostname || "localhost";
    return `${proto}//${host}${trimmed}`;
  }
  return null;
}

const RAW_API = import.meta?.env?.VITE_API_URL;
const FALLBACK_API = (() => {
  const proto = window.location.protocol || "http:";
  const host = window.location.hostname || "localhost";
  // Default ke port 5000 (sesuai server kamu)
  return `${proto}//${host}:5000`;
})();
const API_BASE = normalizeBaseUrl(RAW_API) || FALLBACK_API;

/* ---------- Axios instance w/ retry ---------- */
const api = axios.create({
  baseURL: API_BASE,
//   timeout: 15000,
  withCredentials: false,
});

// Simple retry (max 2x) untuk network error/timeout
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const cfg = error.config || {};
    if (!cfg.__retryCount) cfg.__retryCount = 0;

    const shouldRetry =
      !error.response && // network error/timeout/ERR_EMPTY_RESPONSE
      cfg.__retryCount < 2;

    if (shouldRetry) {
      cfg.__retryCount += 1;
      await new Promise((r) => setTimeout(r, 500 * cfg.__retryCount)); // backoff
      return api(cfg);
    }
    return Promise.reject(error);
  }
);

export default function Beranda() {
  const [mangas, setMangas] = useState([]);
  const [page, setPage] = useState(1);
  const [cat, setCat] = useState("");
  const [genres, setGenres] = useState([]);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState("");
  const [resultS, setResults] = useState([]);

  const [query, setQuery] = useState("update");
  const [mode, setMode] = useState("main");
  const [more, setMore] = useState(true);
  const [inputSearch, setInputSearch] = useState(window.innerWidth >= 768);
  const [theme, setTheme] = useState(localStorage.getItem("mode") || "light");

  const nav = useNavigate();

  // state navigasi & debounce
  const navState = useRef("main");
  const debounceRef = useRef(null);

  // AbortControllers untuk cancel request saat unmount/navigasi
  const abortersRef = useRef(new Set());

  function makeAborter() {
    const controller = new AbortController();
    abortersRef.current.add(controller);
    return controller;
  }
  function clearAborters() {
    abortersRef.current.forEach((c) => c.abort());
    abortersRef.current.clear();
  }

  useEffect(() => {
    localStorage.setItem("mode", theme);
    document.body.setAttribute("data-bs-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.scrollBehavior = "auto";
    const handler = aturBack;
    window.addEventListener("popstate", handler);
    return () => {
      window.removeEventListener("popstate", handler);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      clearAborters();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function aturBack() {
    switch (navState.current) {
      case "show":
        showToMain();
        break;
      case "chapter":
        chapterTo("show");
        break;
      case "history":
        setMode("main");
        break;
      case "chapter_history":
        chapterTo("history");
        setSlug(undefined);
        setManga(undefined);
        break;
      default:
        showToMain();
    }
  }

  function setState(name, updateMode = true) {
    history.pushState({ state: true }, "", "");
    navState.current = name;
    if (updateMode) setMode(name);
  }

  // ===== MODE MAIN =====
  useEffect(() => {
    getdata(1, true);
    getGenres();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, query]);

  function getdata(p = page, reset = false) {
    if (reset) {
      setMangas([]);
      setPage(1);
      setMore(true);
    }
    setLoading(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    debounceRef.current = setTimeout(async () => {
      const controller = makeAborter();
      try {
        if (!navigator.onLine) throw new Error("You are offline");
        const usePage = reset ? 1 : p;

        const { data: items = [] } = await api.get("/manga", {
          signal: controller.signal,
          params: {
            page: usePage,
            genre: cat || undefined, // kirim hanya jika ada
            sort: query || undefined, // backend kamu bisa membaca 'sort'/'query'
          },
        });

        setMangas((prev) => (reset ? items : [...prev, ...items]));
        setPage((prev) => (reset ? 2 : prev + 1));
        setMore(items.length > 0);
      } catch (e) {
        console.error("LIST ERROR:", shortErr(e));
        setMore(false);
      } finally {
        setLoading(false);
        abortersRef.current.delete(controller);
      }
    }, p === 1 || reset ? 0 : 500);
  }

  async function getGenres() {
    const controller = makeAborter();
    try {
      if (!navigator.onLine) throw new Error("You are offline");
      const { data = [] } = await api.get("/genre", {
        signal: controller.signal,
      });
      setGenres(data);
    } catch (e) {
      console.error("GENRE ERROR:", shortErr(e));
    } finally {
      abortersRef.current.delete(controller);
    }
  }

  async function getSearch() {
    if (!search.trim()) return setResults([]);
    const controller = makeAborter();
    try {
      if (!navigator.onLine) throw new Error("You are offline");
      const { data = [] } = await api.get("/search", {
        signal: controller.signal,
        params: { query: search.trim() },
      });
      setResults(data);
    } catch (e) {
      console.error("SEARCH ERROR:", shortErr(e));
    } finally {
      abortersRef.current.delete(controller);
    }
  }

  function modeShow(slug) {
    setSlug(slug);
    setState("show");
  }

  function modeChapter(slug, chapterKe) {
    setState("chapter");
    setSlug(slug);
    setChapterKe(chapterKe);
  }

  function modeChapterHistory(slug, chapterKe) {
    setState("chapter_history", false);
    setMode("chapter");
    setSlug(slug);
    setChapterKe(chapterKe);
  }

  // ===== MODE SHOW =====
  const [slug, setSlug] = useState();
  const [manga, setManga] = useState();

  useEffect(() => {
    if (slug) getManga();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  async function getManga() {
    const controller = makeAborter();
    try {
      const { data } = await api.get(`/detail/${slug}`, {
        signal: controller.signal,
      });
      setManga(data);
    } catch (e) {
      console.error("DETAIL ERROR:", shortErr(e));
      return mode404();
    } finally {
      abortersRef.current.delete(controller);
    }
  }

  function showToMain() {
    setMode("main");
    setSlug(undefined);
    setManga(undefined);
  }

  function mode404() {
    alert("Data tidak ditemukan.");
    showToMain();
  }

  // ===== MODE HISTORY =====
  const [mangasHistory, setMangasHistory] = useState(
    JSON.parse(localStorage.getItem("historys")) || []
  );

  function removeHistory(index) {
    const newHistorys = [...mangasHistory];
    newHistorys.splice(index, 1);
    setMangasHistory(newHistorys);
    localStorage.setItem("historys", JSON.stringify(newHistorys));
  }

  // ===== MODE CHAPTER =====
  const [chapter, setChapter] = useState([]);
  const [chapterKe, setChapterKe] = useState();
  const [indexC, setIndexC] = useState();
  const [mangaChapter, setMangaChapter] = useState({ chapters: [] });

  useEffect(() => {
    if (mode === "chapter" && chapterKe && slug) {
      getdataChapters();
      getChapters();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterKe, mode, slug]);

  function loadingPenuh(_show) {
    // optional overlay
  }

  async function getdataChapters() {
    const controller = makeAborter();
    const idxSlug = mangaChapter.chapters[indexC]?.slug || chapterKe;
    if (typeof indexC === "number" && indexC < 0) return;

    document.body.style.overflow = "hidden";
    loadingPenuh(true);
    try {
      const { data = [] } = await api.get(`/read/${slug}/${idxSlug}`, {
        signal: controller.signal,
      });
      setChapter((prev) => [
        ...prev,
        {
          gambar: `Chapter ${
            idxSlug.split("chapter-")[1]?.replace(/-/g, ".") || ""
          }`,
        },
        ...data,
      ]);
      if (typeof indexC === "number") setIndexC(indexC - 1);
      if (mangaChapter.chapters.length !== 0) setHistory(idxSlug);
    } catch (e) {
      console.error("READ ERROR:", shortErr(e));
      alert("Gagal memuat chapter.");
    } finally {
      setTimeout(() => {
        loadingPenuh(false);
        document.body.style.overflow = "";
      }, 800);
      abortersRef.current.delete(controller);
    }
  }

  async function getChapters() {
    const controller = makeAborter();
    try {
      const { data } = await api.get(`/detail/${slug}`, {
        signal: controller.signal,
      });
      data.chapters.forEach((c, i) => {
        if (c.slug === chapterKe) setIndexC(i - 1);
      });
      setMangaChapter(data);
      setHistory(undefined, data);
    } catch (e) {
      console.error("DETAIL/CHAPTERS ERROR:", shortErr(e));
      return mode404();
    } finally {
      abortersRef.current.delete(controller);
    }
  }

  async function setHistory(slugChapter = chapterKe, data = manga) {
    if (!data) return;
    let historys = JSON.parse(localStorage.getItem("historys")) || [];
    const history = {
      gambar: data.gambar || data.image,
      judul: data.nama || data.judul,
      genre: Array.isArray(data.genre) ? data.genre.join(", ") : data.genre,
      slug,
      slugChapter,
    };
    const idx = historys.findIndex((ht) => ht.slug === history.slug);
    if (idx !== -1) historys.splice(idx, 1);
    if (historys.length >= 20) historys.pop();
    historys = [history, ...historys];
    localStorage.setItem("historys", JSON.stringify(historys));
    setMangasHistory(historys);
  }

  function chapterTo(to) {
    navState.current = to;
    setMode(to);
    setChapter([]);
    setChapterKe(undefined);
    setIndexC(undefined);
    setMangaChapter({ chapters: [] });
  }

  // helper untuk format error singkat
  function shortErr(e) {
    if (axios.isCancel(e)) return "Cancelled";
    if (e.name === "CanceledError") return "Cancelled";
    const code = e.code || "";
    const status = e.response?.status ? ` ${e.response.status}` : "";
    const msg =
      e.response?.data?.message ||
      e.message ||
      "Unknown error";
    return `${code}${status} ${msg}`.trim();
  }

  return (
    <div className="container mt-5">
      {/* info bar kecil soal baseURL (optional; bisa dihapus) */}
      <div className="alert alert-secondary py-2 mb-3">
        API: <code>{API_BASE}</code>
      </div>

      {mode === "main" ? (
        <>
          <div className="row mb-3 ">
            <div className="col-md-2 col-4">
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                className="form-select"
              >
                <option value="">Genre</option>
                {genres.map((genre, index) => (
                  <option value={genre.id} key={index}>
                    {genre.nama}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-2 col-3 p-0 ">
              <select
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="form-select"
              >
                <option value="">All</option>
                <option value="popular">Popular</option>
                <option value="update">Update</option>
                <option value="latest">Latest</option>
                <option value="title">A - Z</option>
                <option value="titlereverse">Z - A</option>
              </select>
            </div>

            <div className="col-md-5 d-flex col-4 p-0 align-items-center ">
              <button
                className="btn btn-primary ms-1 d-md-none d-block"
                onClick={() => setInputSearch(!inputSearch)}
              >
                <i className="bi bi-search"></i>
              </button>
              <button className="btn btn-primary ms-1" onClick={() => setState("history")}>
                <i className="bi bi-clock-history"></i>
              </button>
              <button
                className="btn btn-primary ms-1"
                onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              >
                {theme === "light" ? (
                  <i className="bi bi-moon-stars-fill"></i>
                ) : (
                  <i className="bi bi-sun-fill"></i>
                )}
              </button>
            </div>

            <div className={`col-md-3 ${inputSearch ? "" : "d-none"}`} id="inputSearch">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!search.trim()) return getdata(1, true);
                  const controller = makeAborter();
                  try {
                    const { data: results = [] } = await api.get("/search", {
                      signal: controller.signal,
                      params: { query: search.trim() },
                    });
                    setMangas(
                      results.map((r) => ({
                        slug: r.data,
                        judul: r.value,
                        image: "", // placeholder
                        type: "",
                        chapter: null,
                      }))
                    );
                    setPage(2);
                    setMore(false);
                  } catch (err) {
                    console.error("SEARCH SUBMIT ERROR:", shortErr(err));
                  } finally {
                    abortersRef.current.delete(controller);
                  }
                }}
              >
                <div className="input-group mt-md-0 mt-2">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onBlur={getSearch}
                    className="form-control"
                    placeholder="Cari Komik"
                  />
                  <button className="btn btn-primary" type="submit">
                    <i className="bi bi-search"></i>
                  </button>
                </div>
              </form>
            </div>
          </div>

          <InfiniteScroll
            dataLength={mangas.length}
            next={() => getdata()}
            hasMore={more}
            className="row"
            loader={
              <div className="row my-3 mx-0">
                <div className="col-md-12 d-flex justify-content-center mt-3">
                  <div
                    className="spinner-border text-primary"
                    style={{ width: "3rem", height: "3rem" }}
                    role="status"
                  ></div>
                </div>
              </div>
            }
          >
            {mangas.map((m, index) => (
              <div key={`${m.slug}-${index}`} className="col-md-3 col-6 mb-3">
                <div>
                  <button
                    type="button"
                    className="card shadow text-decoration-none w-100 border-0 p-0 bg-transparent"
                    onClick={() => modeShow(m.slug)}
                    style={{ cursor: "pointer" }}
                  >
                    <img
                      src={m.image || "https://via.placeholder.com/350x500?text=No+Image"}
                      height={"350"}
                      className="card-img-top"
                      alt={m.judul || "cover"}
                      referrerPolicy="no-referrer"
                      onError={(e) => (e.currentTarget.src = "https://via.placeholder.com/350x500?text=No+Image")}
                    />
                    <div className="card-body">
                      <h5 className="card-title">
                        {m.judul?.length > 20 ? m.judul.substring(0, 20) + "..." : m.judul}
                      </h5>
                      <p className="card-text text-secondary">
                        {m.type || m.chapter || ""}
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            ))}
          </InfiniteScroll>
        </>
      ) : mode === "show" ? (
        <>
          {manga ? (
            <div className="row justify-content-center">
              <div className="col-md-3 d-flex justify-content-center">
                <div className="">
                  <img
                    src={manga.gambar || manga.image || "https://via.placeholder.com/350x500?text=No+Image"}
                    alt={manga.nama || manga.judul}
                    className="shadow rounded mb-3 border"
                    referrerPolicy="no-referrer"
                    onError={(e) => (e.currentTarget.src = "https://via.placeholder.com/350x500?text=No+Image")}
                  />
                </div>
              </div>
              <div className="col-md-9 mb-3">
                <div className="card">
                  <ul className="list-group list-group-flush">
                    <li className="list-group-item">{manga.nama || manga.judul}</li>
                    <li className="list-group-item">{manga.author}</li>
                    <li className="list-group-item">{manga.status}</li>
                    <li className="list-group-item">{manga.rilis}</li>
                    <li className="list-group-item">
                      {Array.isArray(manga.genre) ? manga.genre.join(", ") : manga.genre}
                    </li>
                    <li className="list-group-item">
                      <p>{manga.deskripsi}</p>
                    </li>
                  </ul>
                </div>
              </div>
              <div className="col-md-12 mb-3">
                <div className="card">
                  <ul className="list-group list-group-flush">
                    {manga.chapters.map((c, index) => (
                      <li className="list-group-item" key={index}>
                        <button
                          type="button"
                          onClick={() => modeChapter(slug, c.slug)}
                          className="fw-bold text-decoration-none btn btn-link p-0"
                        >
                          {c.nama}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <div className="row ">
              <div className="col-md-12 d-flex justify-content-center">
                <div
                  className="spinner-border text-primary"
                  style={{ width: "3rem", height: "3rem" }}
                  role="status"
                ></div>
              </div>
            </div>
          )}
        </>
      ) : mode === "history" ? (
        <>
          <h1 className="text-center">
            <i className="bi bi-clock-history"></i> History
          </h1>
          <div className="row mt-3">
            {mangasHistory.map((m, index) => (
              <div key={index} className="col-md-3 col-6 mb-3">
                <div>
                  <div className="card shadow text-decoration-none">
                    <img
                      src={m.gambar || m.image || "https://via.placeholder.com/350x500?text=No+Image"}
                      height={"350"}
                      onClick={() => modeChapterHistory(m.slug, m.slugChapter)}
                      className="card-img-top"
                      alt={m.judul}
                      referrerPolicy="no-referrer"
                      onError={(e) => (e.currentTarget.src = "https://via.placeholder.com/350x500?text=No+Image")}
                      style={{ cursor: "pointer" }}
                    />
                    <div className="card-body">
                      <h5
                        className="card-title"
                        onClick={() => modeChapterHistory(m.slug, m.slugChapter)}
                        style={{ cursor: "pointer" }}
                      >
                        {m.judul?.length > 20 ? m.judul.substring(0, 20) + "..." : m.judul}
                      </h5>
                      <div
                        className="d-inline badge bg-success"
                        onClick={() => modeChapterHistory(m.slug, m.slugChapter)}
                        style={{ cursor: "pointer" }}
                      >
                        Chapter{" "}
                        {(m.slugChapter || "").split("chapter-")[1]?.replace(/-/g, ".")}
                      </div>
                      <button
                        className="d-inline badge bg-danger ms-1 border-0"
                        onClick={() => removeHistory(index)}
                        style={{ cursor: "pointer" }}
                      >
                        <i className="bi bi-trash-fill"></i>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : mode === "chapter" ? (
        <>
          <InfiniteScroll
            dataLength={chapter.length}
            hasMore={true}
            className="row justify-content-center"
            scrollThreshold="100px"
            next={getdataChapters}
          >
            {chapter.map((image, index) => (
              <div className="col-md-12 p-0 d-flex justify-content-center" key={index}>
                {!String(image.gambar).includes("Chapter") ? (
                  <img
                    src={image.gambar || image.image}
                    className="img-fluid"
                    alt={String(index)}
                    referrerPolicy="no-referrer"
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                ) : (
                  <h1>{image.gambar}</h1>
                )}
              </div>
            ))}
          </InfiniteScroll>
        </>
      ) : (
        <></>
      )}
    </div>
  );
}
