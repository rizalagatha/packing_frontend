export const getHargaEcerAsli = item => {
  const hargaSpesial = parseFloat(item.harga_spesial) || 0;
  const hargaJual = parseFloat(item.harga_jual) || 0;
  return hargaSpesial > 0 ? hargaSpesial : hargaJual;
};
