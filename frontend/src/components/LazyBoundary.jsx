import { Component } from 'react'
import { Icon } from './icons'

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
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-500">
          <Icon name="warning" className="h-6 w-6" />
        </span>
        <h2 className="font-semibold text-slate-900">Halaman gagal dimuat</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          Coba muat ulang halaman. Jika masih gagal, periksa koneksi internet atau ekstensi browser (misalnya ad-blocker) yang mungkin memblokir halaman ini.
        </p>
        <button onClick={() => window.location.reload()} className="mt-5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
          Muat ulang
        </button>
      </div>
    )
  }
}
