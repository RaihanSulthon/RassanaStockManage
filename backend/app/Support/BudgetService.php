<?php

namespace App\Support;

use App\Enums\RequestStatus;
use App\Models\Item;
use App\Models\KitchenBudget;
use App\Models\UserRequest;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Perhitungan budget bulanan Kitchen per lapangan.
 *  - Budget reguler : nominal khusus bulan itu (override) bila ada, selain itu budget reguler terbaru yang berlaku
 *                     mulai bulan itu atau sebelumnya. Belum pernah ditetapkan = 0.
 *  - Additional     : jumlah tambahan anggaran dari Unbudget Request yang disetujui Admin di bulan itu (tidak permanen).
 *  - Terpakai       : estimasi nilai UR (harga master saat dikirim) yang sudah lolos budget / disetujui Admin di bulan itu.
 *  - Sisa           : reguler + additional - terpakai.
 * UR yang menunggu persetujuan Admin atau ditolak tidak memakai budget.
 */
class BudgetService
{
    /** Status UR yang memakai budget. */
    public const COUNTED = [RequestStatus::Submitted, RequestStatus::Processed];

    public static function month(CarbonInterface|string|null $date = null): Carbon
    {
        return Carbon::parse($date ?? now())->startOfMonth();
    }

    /** @return array{amount: float, source: ?string, record: ?KitchenBudget} */
    public static function regular(int $fieldId, CarbonInterface $month): array
    {
        $m = self::month($month)->toDateString();
        $override = KitchenBudget::where('field_id', $fieldId)->where('type', KitchenBudget::OVERRIDE)
            ->whereDate('month', $m)->orderByDesc('id')->first();
        if ($override) {
            return ['amount' => $override->amount, 'source' => KitchenBudget::OVERRIDE, 'record' => $override];
        }
        $regular = KitchenBudget::where('field_id', $fieldId)->where('type', KitchenBudget::REGULAR)
            ->whereDate('month', '<=', $m)->orderByDesc('month')->orderByDesc('id')->first();

        return $regular
            ? ['amount' => $regular->amount, 'source' => KitchenBudget::REGULAR, 'record' => $regular]
            : ['amount' => 0.0, 'source' => null, 'record' => null];
    }

    /**
     * Ringkasan budget satu lapangan pada satu bulan.
     *
     * @return array{month: string, regular: float, regular_source: ?string, additional: float, total: float, used: float, remaining: float, configured: bool}
     */
    public static function summary(int $fieldId, CarbonInterface $month): array
    {
        $m = self::month($month);
        $reg = self::regular($fieldId, $m);
        $counted = UserRequest::where('field_id', $fieldId)->whereDate('budget_month', $m->toDateString())
            ->whereIn('status', array_map(fn ($s) => $s->value, self::COUNTED));
        $used = round((float) (clone $counted)->sum('estimated_total'), 2);
        $additional = round((float) (clone $counted)->sum('additional_budget'), 2);
        $total = round($reg['amount'] + $additional, 2);

        return [
            'month' => $m->format('Y-m'),
            'regular' => round($reg['amount'], 2),
            'regular_source' => $reg['source'],
            'additional' => $additional,
            'total' => $total,
            'used' => $used,
            'remaining' => round($total - $used, 2),
            'configured' => $reg['source'] !== null,
        ];
    }

    /**
     * Estimasi nilai UR dari harga master barang (yang diinput Admin).
     * Barang yang belum punya harga tidak bisa diestimasi: Kitchen diminta menghubungi Admin (tanpa menampilkan harga).
     *
     * @param  Collection<int, \App\Models\UserRequestItem>  $lines
     * @return array{total: float, prices: array<int, float>}
     */
    public static function estimate(Collection $lines): array
    {
        $items = Item::whereIn('id', $lines->pluck('item_id'))->get(['id', 'name', 'brand', 'price'])->keyBy('id');
        $missing = $lines->filter(fn ($l) => $items[$l->item_id]?->price === null)->map(fn ($l) => $items[$l->item_id]?->label ?? "#{$l->item_id}");
        if ($missing->isNotEmpty()) {
            throw ValidationException::withMessages(['budget' => [
                'Harga '.$missing->implode(', ').' belum diisi Admin sehingga budget tidak bisa dihitung. Hubungi Admin untuk melengkapi harga barang.',
            ]]);
        }
        $prices = $lines->mapWithKeys(fn ($l) => [$l->item_id => (float) $items[$l->item_id]->price])->all();
        $total = round($lines->sum(fn ($l) => $l->quantity * $prices[$l->item_id]), 2);

        return ['total' => $total, 'prices' => $prices];
    }

    /** Apakah estimasi masih muat di sisa budget. */
    public static function fits(float $estimate, array $summary): bool
    {
        return $estimate <= $summary['remaining'] + 0.005;
    }

    /** Kekurangan yang perlu ditutup additional budget (sisa negatif dianggap 0). */
    public static function shortfall(float $estimate, array $summary): float
    {
        return max(0.0, round($estimate - max(0.0, $summary['remaining']), 2));
    }
}
