(function (global) {
  'use strict';

  /**
   * 2026년 대한민국 근로소득세(지방소득세 10% 포함) 및 4대보험 공용 시뮬레이션 엔진
   * - 국민연금: 근로자 4.75% (2026.07 기준 월 기준소득 상한 659만 원 / 하한 41만 원)
   * - 건강보험: 근로자 3.595% + 장기요양보험(건강보험료의 13.14%)
   * - 고용보험: 근로자 0.9%
   * - 근로소득세: 8단계 기본세율 + 근로소득공제(2,000만 상한) + 인적공제(150만) + 근로소득세액공제(1.2억 초과 구간 포함) + 표준세액공제(13만)
   * - 복지포인트: 대법원 2024. 12. 24. 선고 2024두34122 판결 기준 근로소득 과세 합산(3단계 세액 분리 계산)
   */

  function calcEarnedDeduction(grossTaxableWon) {
    var g = Math.max(0, grossTaxableWon);
    var ded = 0;
    if (g <= 5000000) ded = g * 0.7;
    else if (g <= 15000000) ded = 3500000 + (g - 5000000) * 0.4;
    else if (g <= 45000000) ded = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) ded = 12000000 + (g - 45000000) * 0.05;
    else ded = 14750000 + (g - 100000000) * 0.02;
    return Math.min(20000000, ded);
  }

  function calcTaxCreditCap(grossTaxableWon) {
    var g = Math.max(0, grossTaxableWon);
    if (g <= 33000000) return 740000;
    if (g <= 70000000) return Math.max(660000, 740000 - (g - 33000000) * 0.008);
    if (g <= 120000000) return Math.max(500000, 660000 - (g - 70000000) * 0.5);
    return Math.max(200000, 500000 - (g - 120000000) * 0.5);
  }

  function calcIncomeTax(taxableAnnualWon, annualInsDedWon) {
    var g = Math.max(0, taxableAnnualWon);
    var ded = calcEarnedDeduction(g);
    var insDed = annualInsDedWon != null ? Math.max(0, annualInsDedWon) : Math.min(g * 0.093, 9500000);
    var base = Math.max(0, g - ded - 1500000 - insDed);

    var tax = 0, rateLabel = '6%';
    if (base <= 14000000) { tax = base * 0.06; rateLabel = '6%'; }
    else if (base <= 50000000) { tax = base * 0.15 - 1260000; rateLabel = '15%'; }
    else if (base <= 88000000) { tax = base * 0.24 - 5760000; rateLabel = '24%'; }
    else if (base <= 150000000) { tax = base * 0.35 - 15440000; rateLabel = '35%'; }
    else if (base <= 300000000) { tax = base * 0.38 - 19940000; rateLabel = '38%'; }
    else if (base <= 500000000) { tax = base * 0.40 - 25940000; rateLabel = '40%'; }
    else if (base <= 1000000000) { tax = base * 0.42 - 35940000; rateLabel = '42%'; }
    else { tax = base * 0.45 - 65940000; rateLabel = '45%'; }

    var credit = tax <= 1300000 ? tax * 0.55 : 715000 + (tax - 1300000) * 0.3;
    var creditCap = calcTaxCreditCap(g);
    var incomeTax = Math.max(0, tax - Math.min(credit, creditCap) - 130000);
    return {
      annualIncomeTax: Math.round(incomeTax),
      annualLocalTax: Math.round(incomeTax * 0.1),
      annualTax: Math.round(incomeTax * 1.1),
      rateLabel: rateLabel
    };
  }

  function simulate(cfg) {
    var baseMan = Math.max(0, Number(cfg.baseMan) || 0);
    var bonusMan = Math.max(0, Number(cfg.bonusMan) || 0);
    var welfareMan = Math.max(0, Number(cfg.welfareMan) || 0);
    var mealTaxFree = cfg.mealTaxFree !== false;
    var welfareTaxed = cfg.welfareTaxed !== false;
    var workHours = Math.max(1, Number(cfg.workHours) || 44.4);

    var baseAnnualWon = baseMan * 10000;
    var bonusWon = bonusMan * 10000;
    var welfareWon = welfareMan * 10000;
    var totalCashWon = baseAnnualWon + bonusWon;
    var totalCompWon = totalCashWon + welfareWon;

    var mealNonTaxWon = mealTaxFree ? Math.min(2400000, baseAnnualWon) : 0;
    var welfareTaxableWon = welfareTaxed ? welfareWon : 0;

    var baseTaxableWon = Math.max(0, baseAnnualWon - mealNonTaxWon);
    var cashTaxableWon = Math.max(0, totalCashWon - mealNonTaxWon);
    var allTaxableWon = cashTaxableWon + welfareTaxableWon;

    var mBaseTaxable = baseTaxableWon / 12;
    var mPension = mBaseTaxable > 0 ? Math.round(Math.min(6590000, Math.max(410000, mBaseTaxable)) * 0.0475) : 0;
    var mHealth = Math.round(mBaseTaxable * 0.03595);
    var mCare = Math.round(mHealth * 0.1314);
    var mEmp = Math.round(mBaseTaxable * 0.009);
    var baseInsAnnual = (mPension + mHealth + mCare + mEmp) * 12;

    var annualPensionCap = Math.round(Math.min(6590000 * 12, Math.max(410000 * 12, cashTaxableWon)) * 0.0475);
    var bonusPension = bonusWon > 0 ? Math.max(0, annualPensionCap - mPension * 12) : 0;
    var bonusHealth = Math.round(bonusWon * 0.03595);
    var bonusCare = Math.round(bonusHealth * 0.1314);
    var bonusEmp = Math.round(bonusWon * 0.009);
    var bonusIns = bonusPension + bonusHealth + bonusCare + bonusEmp;
    var annualIns = baseInsAnnual + bonusIns;

    // 3단계 세금 분리: 기본급(t0) / 기본급+성과급(t1) / 기본급+성과급+복지(t2)
    var t0 = calcIncomeTax(baseTaxableWon, baseInsAnnual);
    var t1 = calcIncomeTax(cashTaxableWon, annualIns);
    var t2 = calcIncomeTax(allTaxableWon, annualIns);

    var bonusTax = Math.max(0, t1.annualTax - t0.annualTax);
    var welfareTax = Math.max(0, t2.annualTax - t1.annualTax);

    var mTax = Math.round(t0.annualTax / 12);
    var mDeduct = mPension + mHealth + mCare + mEmp + mTax;
    var monthlyNet = Math.max(0, Math.round(baseAnnualWon / 12 - mDeduct));
    var baseNetAnnual = monthlyNet * 12;

    // 성과급 세후는 복지 과세 여부와 독립 유지
    var bonusNet = Math.max(0, bonusWon - bonusTax - bonusIns);
    var annualDeduct = annualIns + t2.annualTax;

    var annualNetCash = Math.max(0, baseNetAnnual + bonusNet - welfareTax);
    var annualNetTotal = Math.max(0, totalCompWon - annualDeduct);

    var hourly40 = Math.round(annualNetCash / (40 * 52));
    var hourlyCur = Math.round(annualNetCash / (workHours * 52));

    return {
      baseAnnualWon: baseAnnualWon,
      bonusWon: bonusWon,
      welfareWon: welfareWon,
      totalCashWon: totalCashWon,
      totalCompensation: totalCompWon,
      monthlyNet: monthlyNet,
      baseNetAnnual: baseNetAnnual,
      bonusNet: bonusNet,
      bonusTax: bonusTax,
      bonusIns: bonusIns,
      welfareTax: welfareTax,
      annualIns: annualIns,
      totalTax: t2.annualTax,
      annualDeduct: annualDeduct,
      annualNetCash: annualNetCash,
      annualNet: annualNetTotal,
      effRateCash: totalCashWon > 0 ? (annualDeduct / totalCashWon) * 100 : 0,
      effRate: totalCompWon > 0 ? (annualDeduct / totalCompWon) * 100 : 0,
      rateLabel: t2.rateLabel,
      mPension: mPension,
      mHealthCare: mHealth + mCare,
      mEmp: mEmp,
      mTax: mTax,
      hourly40: hourly40,
      hourlyCur: hourlyCur
    };
  }

  global.TAV_SALARY_2026 = {
    calcIncomeTax: calcIncomeTax,
    simulate: simulate
  };
})(typeof window !== 'undefined' ? window : globalThis);
