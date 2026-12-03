const totalLabelPlugin = {
  id: 'totalLabel',
  afterDatasetsDraw(chart) {
    const { ctx, data } = chart;

    ctx.save();
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    data.labels.forEach((label, i) => {
      let total = 0;
      data.datasets.forEach(ds => {
        total += ds.data[i];
      });

      const meta = chart.getDatasetMeta(data.datasets.length - 1);
      const bar = meta.data[i];

      ctx.fillText(total, bar.x, bar.y - 4);
    });

    ctx.restore();
  }
};


// Functie om de afleveringen per jaar te tellen en weer te geven in een Chart.js gestapelde staafdiagram
function loadEpisodesPerYear() {
    // Fetch het JSON-bestand
    fetch('episodes.json')
    .then(response => {
        // Controleer of het laden van het bestand succesvol is
        if (!response.ok) {
            throw new Error('Failed to load JSON data');
        }
        return response.json();
    })
    .then(data => {
        // Object om het aantal afleveringen per jaar en categorie bij te houden
        const episodesPerYear = {};

        // Loop door de afleveringen om ze te groeperen per jaar en categorie
        data.forEach(episode => {
            const year = new Date(episode.datum).getFullYear();
            const category = episode.categorie;

            if (!episodesPerYear[year]) {
                episodesPerYear[year] = {
                    'nieuws': 0,
                    'achtergrond': 0,
                    'reportage': 0,
                    'interview': 0
                };
            }

            episodesPerYear[year][category]++;
        });

        // Labels voor het staafdiagram
        const years = Object.keys(episodesPerYear);
        const labels = years.map(year => year.toString());

        // Data voor het staafdiagram per categorie
        const datasets = Object.keys(categoryColors).map(category => {
            return {
                label: category,
                data: years.map(year => episodesPerYear[year][category] || 0),
                backgroundColor: () => kbCategorieKleur(category)
            };
        });

        // Creeër een canvas voor het staafdiagram
        const ctx = document.getElementById('yearBarChart');

        // Creeër het staafdiagram
        kbGrafiek(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: datasets
            },
            plugins: [totalLabelPlugin],
            options: {
                responsive: true,
                scales: {
                    x: {
                      stacked: true,
                    },
                    y: {
                      stacked: true,
                      ticks: {
                        stepSize: 5
                      }
                    }
                  },
                  plugins: {
                    legend: {
                        position: 'bottom',
                        display: true
                    }
                  }
            }
        });
    })
    .catch(error => {
        console.error('Error:', error);
        // Melding op de pagina zelf, niet als pop-up
        const canvas = document.getElementById('yearBarChart');
        if (canvas) {
            const melding = document.createElement('p');
            melding.className = 'small kb-muted mt-3';
            melding.textContent = 'De afleveringen konden niet geladen worden. Probeer het later nog eens.';
            canvas.replaceWith(melding);
        }
    });
}

// Roep de functie aan om de afleveringen per jaar weer te geven wanneer de pagina geladen is
window.onload = loadEpisodesPerYear();

// Kleuren toewijzen aan categorieën
const categoryColors = {
    // Kleuren komen uit de CSS (--kb-cat-*), zie kbCategorieKleur in theme.js
    'nieuws': 'nieuws',
    'achtergrond': 'achtergrond',
    'reportage': 'reportage',
    'interview': 'interview'
};