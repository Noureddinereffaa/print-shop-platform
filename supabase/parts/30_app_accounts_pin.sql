-- 30_app_accounts_pin.sql — ضبط الأكواد الابتدائية (لمن لم يسجل دخوله بعد) وصلاحيات service_role
begin;
grant all on app_accounts to service_role;

update app_accounts set pin_hash = '14e774ab0c37ebe3431f1dad8c3e848c:b6529a9de33e1c095fe6ff2935642ecf22637185a16a5c7cac56965a87e5e49b87f7d2275e24b302d2daa3af243aec4bf811712a62dfce91db8234991e05318f', pin_length = 4 where username = 'admin' and last_login_at is null;
update app_accounts set pin_hash = 'aff25ec0e10f456c7e2c0b7fe38fb0e3:59f2076641b631912d6126d3295ffabafffeda341d7c4804ed266878702d3bba77b65dfb16c38f996a6114a58fd4dd9e4576203c6115876909f00f4b4c2b96fd', pin_length = 4 where username = 'com1' and last_login_at is null;
update app_accounts set pin_hash = '5941c6c87b43f6c75aa2f6b34f482b60:75e40e2e4989bd5cadbe51afacca4d90065bed8ccc5a63b8282f3c435aa0653d98c84c64f04dfd8ce986b5d43f9bcaf1786d0ef4a9f782cea1ffd1d57c282dce', pin_length = 4 where username = 'com2' and last_login_at is null;
update app_accounts set pin_hash = 'eb98fb82ef792342d585295f963b5efa:7715de4c21000c4fd32d2bbe981689c04c4debbb8181dc2c132ea48d76360cef16f0e93bebd70ecc997f0188377dd4c777da6b1e5d4ded09fae6fa1501406a7b', pin_length = 4 where username = 'com3' and last_login_at is null;
update app_accounts set pin_hash = 'c95bcb2725a1bfadba16540bceaa5b3e:a08d1b174c4f033a542c4a0059355e7ed367d3e1bb980c2af3e03769511e0327a036c870df35eb3e535e029f324e72600ba47c3c226a1067deda8ff8290caf6b', pin_length = 4 where username = 'com4' and last_login_at is null;
update app_accounts set pin_hash = '1a21c81001f8fb71aab0811d142fa15b:183e47d74edd30d1de32effc45ed11d1b722c94e0dd865c7b296d38ccdb938b59c64e1567e9f1a9f89f5614ed0a0dbc91f7c9c5b8ad7e5db05a248e222055a4e', pin_length = 4 where username = 'ser1' and last_login_at is null;
update app_accounts set pin_hash = '5c1f60a7debd45c492952599ccb22850:c47e5ceb2fe9c983913265382556cb351d087299f0ac933d904b5521d09114d9d502443bb1539a8e4344a634ddd344d1dcf8ba5b9159128edb9b3a1bfd4bed83', pin_length = 4 where username = 'ser2' and last_login_at is null;
update app_accounts set pin_hash = '4cddb890092c2d604f3dfd673dd02cb0:00eda96e1915b0b3940484853c5a078bb55302b3d134adbd18700d674e3586180f002a895a56ca8650df500e3297e542e8d035ddee8b0f7c831080aa3ec46071', pin_length = 4 where username = 'ser3' and last_login_at is null;
update app_accounts set pin_hash = '451813e8f4cb4c9d209713a7060dbafd:0f6afd767cd1d2cda8ad0c920d146fa874a946c19cffc40c0e73ab89c78c3ee0065c477c0a90adc81487a4f68b5728c0ce0a4c72fb630506d9782726755e7e00', pin_length = 4 where username = 'other' and last_login_at is null;

commit;
