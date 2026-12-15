import localities from '@/data/cote-ivoire-localities.json';

export default function CountryLocalityDatalist() {
  return (
    <>
      <datalist id="ci-municipalities">
        {localities.municipalities.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <datalist id="ci-regions">
        {localities.regions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}
