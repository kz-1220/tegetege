-- 照合番号がまだない注文は空文字ではなく NULL にする（空文字が2件目で一意制約 orders_pay_ref_idx に違反していた）
update orders set pay_ref = null where pay_ref = '';
