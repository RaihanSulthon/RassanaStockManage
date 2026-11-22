import { Component } from 'react'

/**
 * Menangkap error saat halaman yang dimuat terpisah (lazy) gagal diunduh,
 * supaya aplikasi tidak berubah jadi layar putih kosong.
 */
export default class LazyBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="rounded-lg bg-white p-6 shadow">
        <h2 className="font-semibold text-slate-800">Halaman gagal dimuat</h2>
        <p className="mt-1 text-sm text-slate-600">
          Coba muat ulang halaman. Jika masih gagal, periksa koneksi internet atau ekstensi browser (misalnya ad-blocker) yang mungkin memblokir halaman ini.
        </p>
        <button onClick={() => window.location.reload()} className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
          Muat ulang
        </button>
      </div>
    )
  }
}
