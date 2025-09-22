import axios from "axios";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";

/* ---------- API URL Normalizer (sama seperti di Beranda.jsx) ---------- */
function normalizeBaseUrl(raw) {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, "");
    if (/^[\w\.\-]+(:\d+)?(\/|$)/i.test(trimmed)) {
        const proto = window.location.protocol || "http:";
        return `${proto}//${trimmed.replace(/\/+$/, "")}`;
    }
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
    return `${proto}//${host}:5000`;
})();
const API_BASE = normalizeBaseUrl(RAW_API) || FALLBACK_API;

/* ---------- Axios instance (timeout + retry ringan) ---------- */
const api = axios.create({
    baseURL: API_BASE,
    timeout: 15000,
});
api.interceptors.response.use(
    (res) => res,
    async (error) => {
        const cfg = error.config || {};
        if (!cfg.__retryCount) cfg.__retryCount = 0;
        const shouldRetry = !error.response && cfg.__retryCount < 2;
        if (shouldRetry) {
            cfg.__retryCount += 1;
            await new Promise((r) => setTimeout(r, 500 * cfg.__retryCount));
            return api(cfg);
        }
        return Promise.reject(error);
    }
);

export default function Detail() {
    const { slug } = useParams();
    const nav = useNavigate();

    const [manga, setManga] = useState();
    const [loading, setLoading] = useState(true);
    const aborterRef = useRef(null);

    useEffect(() => {
        getData();
        return () => {
            if (aborterRef.current) aborterRef.current.abort();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slug]);

    async function getData() {
        if (aborterRef.current) aborterRef.current.abort();
        const controller = new AbortController();
        aborterRef.current = controller;
        setLoading(true);

        try {
            if (!navigator.onLine) throw new Error("You are offline");

            // Coba endpoint /detail/:slug (sesuai Beranda.jsx), fallback ke /manga/:slug
            let resp;
            try {
                resp = await api.get(`/detail/${slug}`, { signal: controller.signal });
            } catch (e) {
                // Kalau 404/bukan network error, coba endpoint alternatif
                if (e.response?.status === 404 || e.response?.status === 400) {
                    resp = await api.get(`/manga/${slug}`, { signal: controller.signal });
                } else {
                    throw e;
                }
            }

            const data = resp?.data || {};
            setManga(data);
        } catch (e) {
            console.error("DETAIL ERROR:", shortErr(e));
            mode404();
        } finally {
            setLoading(false);
        }
    }

    function mode404() {
        alert("Data tidak ditemukan.");
        // balik ke halaman sebelumnya jika ada, kalau tidak ke '/'
        if (window.history.length > 1) nav(-1);
        else nav("/", { replace: true });
    }

    function shortErr(e) {
        if (axios.isCancel(e) || e.name === "CanceledError") return "Cancelled";
        const code = e.code || "";
        const status = e.response?.status ? ` ${e.response.status}` : "";
        const msg = e.response?.data?.message || e.message || "Unknown error";
        return `${code}${status} ${msg}`.trim();
    }

    return (
        <div className="container mt-5">
            {/* Info baseURL (optional; hapus jika tak perlu) */}
            <div className="alert alert-secondary py-2 mb-3">
                API: <code>{API_BASE}</code>
            </div>

            {loading ? (
                <div className="row ">
                    <div className="col-md-12 d-flex justify-content-center">
                        <div
                            className="spinner-border text-primary"
                            style={{ width: "3rem", height: "3rem" }}
                            role="status"
                        ></div>
                    </div>
                </div>
            ) : manga ? (
                <div className="row justify-content-center">
                    <div className="col-md-3 d-flex justify-content-center">
                        <div className="">
                            <img
                                src={manga.gambar || manga.image || "https://via.placeholder.com/350x500?text=No+Image"}
                                alt={manga.nama || manga.judul || "cover"}
                                className="img-fluid rounded w-100 shadow"
                                style={{ maxHeight: "500px", objectFit: "cover" }}
                                referrerPolicy="no-referrer"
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
                                {(manga.chapters || []).map((chapter, index) => (
                                    <li className="list-group-item" key={`${chapter?.slug || index}`}>
                                        <Link
                                            to={`/manga/${slug}/${chapter.slug}`}
                                            className="fw-bold text-decoration-none"
                                        >
                                            {chapter.nama}
                                        </Link>
                                    </li>
                                ))}
                                {!manga.chapters?.length && (
                                    <li className="list-group-item text-secondary">Belum ada chapter.</li>
                                )}
                            </ul>
                        </div>
                    </div>
                </div>
            ) : (
                <div className="alert alert-warning">Data tidak ditemukan.</div>
            )}
        </div>
    );
}
