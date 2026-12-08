---
{
  "project_name": "PFAD",
  "description": "What the strongest activations of a vision neuron leave out, and how PFAD can recover recurring responses elsewhere in the distribution.",
  "title": "The PFAD Not Taken",
  "subtitle": "Characterizing Polysemanticity via Feature Affine Decomposition",
  "year": "2026",
  "authors": [
    {"name": "Kirill Bykov", "affiliations": "1,2,3"},
    {"name": "María A. Bravo", "affiliations": "1,2,3"},
    {"name": "Laura Kopf", "affiliations": "4,5"},
    {"name": "Zeynep Akata", "affiliations": "1,2,3"}
  ],
  "institutions": [
    {"mark": "1", "name": "TU Munich"},
    {"mark": "2", "name": "Helmholtz Munich"},
    {"mark": "3", "name": "Munich Center for Machine Learning"},
    {"mark": "4", "name": "BIFOLD"},
    {"mark": "5", "name": "TU Berlin"}
  ],
  "eyebrow": "NeurIPS 2026",
  "repository": "https://github.com/lapalap/pfad",
  "citation_key": "bykov2026pfad"
}
---

<figure id="projection" class="nf-wide">
  <pfad-projection></pfad-projection>
</figure>

<p class="tldr"><strong>TL;DR</strong> The images that excite a neuron most show only part of what it responds to. PFAD fits the neuron’s response across all images with a few simple experts, one per pattern, and describes each expert with example images and words. A single number, the effective decomposition rank, tells you how many distinct patterns a neuron carries.</p>

The usual way to find out what a neuron in a vision model does is to show it a large set of images and look at the handful that excite it most. That is a bit like studying the ground beneath a city by looking only at its biggest earthquakes. The big ones are hard to miss, but most of the activity underground comes as small tremors that no one feels, and those tremors can trace faults the big quakes never touch. Neurons are similar. A unit whose top images are all ambulances can also respond, a little more weakly but very reliably, to dogs. The dogs never make the top ten, so you would not think to look for them. PFAD is a way to listen to the tremors too.

## How PFAD works {#method}

For every image $x$, PFAD uses two things we already have: the neuron’s activation $\var{activation}{y(x)}$ and an embedding $\var{embedding}{z(x)}$ of the image from a separate encoder such as SigLIP2. The embedding gives us coordinates in which to describe images. PFAD approximates the neuron with a few *experts*, each a linear function of the embedding, and a gate $\var{assignment}{h}$ that picks one expert for every image:

:::equation approx How PFAD approximates the neuron
\var{activation}{y(x)} \approx \var{direction}{w}_{\var{assignment}{h(x,y)}}^\top \var{embedding}{z(x)} + \var{offset}{b}_{\var{assignment}{h(x,y)}}
:::

For a fixed number of experts $\var{nexperts}{K}$, PFAD minimizes the squared error of every image under the expert it is assigned to. The gate picks the expert with the smallest error, with two small corrections:

:::equation loss The PFAD objective
\begin{gathered}
\var{loss}{\mathcal{L}_K} = \sum_{k=1}^{\var{nexperts}{K}} \sum_{x \in \var{members}{R_k}} \big(\var{activation}{y(x)} - \var{direction}{w}_k^\top \var{embedding}{z(x)} - \var{offset}{b}_k\big)^2 \\[8pt]
\var{assignment}{h(x,y)} = \arg\min_k \Big[\, \var{residual}{r_k^2(x)} + \frac{\var{inter}{\lambda_{\mathrm{inter}}}}{\var{nexperts}{K} - 1} \sum_{\ell \neq k} \max\big(0,\ \var{unitembed}{\hat z(x)}^\top \var{prototype}{\hat t_\ell}\big) - \var{eta}{\eta}\, \var{scale}{\bar s}\, \var{deficit}{\delta_k} \Big]
\end{gathered}
:::

Fitting alternates two steps, much as in k-means: send every image through the gate, then refit each expert by ridge regression on its own images. The middle term of the gate charges an image for looking like the top images of the *other* experts, which keeps each expert visually coherent. The last term gives a small bonus to experts that get too few images. PFAD starts with one expert and adds more until the $R^2$ on held-out images reaches a target $\var{tau}{\tau}$.

There is one twist. The gate looks at the activation $y$, not just at the embedding, so two images that look alike can go to different experts if the neuron treats them differently. That is what lets PFAD separate patterns that overlap in embedding space. Figure 1 runs the whole procedure on a synthetic neuron that responds to three hidden concepts.

<figure class="neuron-figure nf-wide" id="method-demo">
  <pfad-method data-src="./data/synthetic"></pfad-method>
  <figcaption><strong>Figure 1.</strong> PFAD on a synthetic neuron with three hidden concepts. Each point is an image, placed by its expert estimates. Click a bar to pick <em>K</em>.</figcaption>
</figure>

Once the experts are fit, we name them. We average the embeddings of each expert’s top images and, when the encoder also embeds text, look up the nearest words in a large vocabulary. With an image-only encoder, the example images do the talking.

## The ambulance neuron that likes dogs {#example-dogs}

Neuron 417 in layer `mixed4d` of InceptionV1 looks like an emergency-vehicle detector. Its five strongest ImageNet images are an RV, a police car, and three ambulances. When we fit PFAD on all 1.28 million training images, it splits the neuron into two experts. One covers vans. The other, which takes two thirds of the images, covers dogs. Together they explain 81% of the variance on held-out images. A vision-language model shown each expert’s top images calls them “black and tan dogs” and “various minivans and a dog” (a dingo slipped into the vans). The closest words are “Bernese mountain dog” and “minivan.”

In SigLIP2 space the two expert directions are 73° apart. Figure 2 shows the images in the plane they span, alongside the activation distributions. The two groups overlap a lot in this plane, and the activation is what keeps them apart. The distributions show why the dogs are easy to miss: the dog expert tops out near 6σ, while the top images all sit near 9σ.

<figure class="neuron-figure nf-wide" id="directions">
  <pfad-plane data-src="./data/inceptionv1_417" data-names="Dogs;Various minivans"></pfad-plane>
  <figcaption><strong>Figure 2.</strong> Neuron <code>mixed4d:417</code> and its two experts in SigLIP2 space. Click an expert to show it alone.</figcaption>
</figure>

## How many patterns? {#edr}

Counting experts is not the same as counting patterns. Two experts can cover nearly the same images, and an expert that takes 1% of the images should not count as much as one that takes half. The *effective decomposition rank* (EDR) accounts for both. It weights each expert by its share of the images and compares experts through representative embeddings, the normalized mean embedding of each expert’s top images:

:::equation edr Effective decomposition rank
\begin{gathered}
(\var{similarity}{S_\pi})_{kl} = \sqrt{\var{usage}{\pi_k}\,\var{usage}{\pi_l}}\;\var{representative}{\hat{e}_k}^\top \var{representative}{\hat{e}_l} \\[4pt]
\mathrm{EDR} = \exp\Big(-\sum_i \var{spectrum}{p_i} \log \var{spectrum}{p_i}\Big)
\end{gathered}
:::

EDR is 1 when all experts point the same way, and $K$ when $K$ experts take equal shares and point in unrelated directions. That makes it a rough gauge of how monosemantic a neuron is: the closer to 1, the more the neuron sticks to one thing. Like the experts, EDR lives in the chosen embedding space, so compare values only under the same encoder. The dog and van experts above have an EDR of 1.49. Figure 3 lets you try other pairs.

<figure class="neuron-figure" id="edr-demo">
  <pfad-edr></pfad-edr>
  <figcaption><strong>Figure 3.</strong> EDR for two experts. Drag the copper arrow; the last preset is neuron 417.</figcaption>
</figure>

## A neuron with many faces {#example-faces}

Some neurons need more than two experts. Neuron 55 in layer `mixed4e` of InceptionV1 responds to old cars, arctic foxes, kittens, red pandas, and a few more things. Figure 4 shows PFAD fits of this neuron with one to ten experts. One expert explains half of the variance on held-out images (R² = 0.50). Seven explain 88%. Their EDR is only 2.18, though. Two experts share the cars and five share the furry animals, so the neuron carries roughly two broad patterns, each split into finer ones.

The second slider controls how hard PFAD works during fitting to keep rarely used experts alive. Play with both sliders, and click an expert’s name to see where its images sit.

<figure class="neuron-figure nf-wide" id="experts-fig">
  <pfad-umap3d data-src="./data/inceptionv1_55_inter50_balance" data-k="7" data-strength="5"></pfad-umap3d>
  <figcaption><strong>Figure 4.</strong> Neuron <code>mixed4e:55</code> with one to ten experts. Height is activation, color is expert.</figcaption>
</figure>

## How well does it work? {#evaluation}

To check that PFAD finds patterns that are really there, we built neurons whose ingredients we know. Each synthetic neuron mixes up to five ImageNet classes, scored by CLIP and combined either with a max (fire if any class is present) or with a random weighted sum. Given the right number of experts, PFAD generally recovers the source classes better than clustering the top images. When PFAD picks the number of experts itself, the average EDR rises with the number of classes mixed in.

The harder test is the one from the introduction. We built neurons with three ingredients, one of which produces only moderate activations and never appears among the top 100 images, although it covers roughly a quarter to a third of the data. PFAD recovers this hidden ingredient with a recall of 0.63 and 0.43 in two settings, against 0.40 and 0.05 for the best clustering baseline. It does not always find it, but it finds it far more often than a look at the top would.

On real neurons, we asked whether the experts are easier to describe than the neurons they come from. We took 50 neurons from each of five vision models, labeled every expert with its nearest vocabulary term, and scored the labels with CoSy. CoSy generates images from a label with a text-to-image model and checks how strongly the neuron responds to them compared with natural control images. AUC measures how well the two sets of images separate, and MAD how far apart their mean activations are. Table 1 compares PFAD’s best expert per neuron with three methods that give each neuron a single label.

<figure class="nf-table" id="cosy-table">
  <figcaption><strong>Table 1.</strong> CoSy scores on 50 neurons per model (higher is better). PFAD uses its best expert per neuron.</figcaption>
  <div class="nf-table-scroll">
  <table>
    <thead>
      <tr><th></th><th></th><th colspan="4">ImageNet</th><th>Places365</th></tr>
      <tr><th scope="col">Method</th><th></th><th scope="col">ResNet18</th><th scope="col">ResNet50</th><th scope="col">ViT-B/16</th><th scope="col">DINO ViT-S/8</th><th scope="col">ResNet50</th></tr>
    </thead>
    <tbody>
      <tr class="nf-ours"><th rowspan="2" scope="rowgroup">PFAD (ours)</th><td class="nf-metric">AUC</td><td><strong>0.94<small>±0.09</small></strong></td><td><strong>0.96<small>±0.09</small></strong></td><td><strong>0.89<small>±0.11</small></strong></td><td><strong>0.95<small>±0.08</small></strong></td><td>0.92<small>±0.13</small></td></tr>
      <tr class="nf-ours"><td class="nf-metric">MAD</td><td>3.79<small>±1.94</small></td><td>4.82<small>±2.47</small></td><td><strong>1.69<small>±0.69</small></strong></td><td>4.18<small>±2.36</small></td><td><strong>3.84<small>±2.64</small></strong></td></tr>
      <tr><th rowspan="2" scope="rowgroup">MILAN</th><td class="nf-metric">AUC</td><td>0.61<small>±0.23</small></td><td>0.44<small>±0.23</small></td><td>0.53<small>±0.19</small></td><td>0.59<small>±0.21</small></td><td>0.65<small>±0.28</small></td></tr>
      <tr><td class="nf-metric">MAD</td><td>0.69<small>±1.35</small></td><td>−0.08<small>±0.72</small></td><td>0.12<small>±0.76</small></td><td>0.37<small>±0.91</small></td><td>1.11<small>±1.67</small></td></tr>
      <tr><th rowspan="2" scope="rowgroup">CLIP-Dissect</th><td class="nf-metric">AUC</td><td>0.93<small>±0.11</small></td><td>0.95<small>±0.08</small></td><td>0.78<small>±0.19</small></td><td><strong>0.95<small>±0.08</small></strong></td><td>0.92<small>±0.11</small></td></tr>
      <tr><td class="nf-metric">MAD</td><td><strong>3.85<small>±1.88</small></strong></td><td><strong>4.98<small>±2.57</small></strong></td><td>1.29<small>±1.01</small></td><td><strong>4.59<small>±2.62</small></strong></td><td>3.73<small>±2.39</small></td></tr>
      <tr><th rowspan="2" scope="rowgroup">INVERT</th><td class="nf-metric">AUC</td><td>0.93<small>±0.11</small></td><td><strong>0.96<small>±0.06</small></strong></td><td><strong>0.89<small>±0.17</small></strong></td><td>0.73<small>±0.27</small></td><td><strong>0.94<small>±0.08</small></strong></td></tr>
      <tr><td class="nf-metric">MAD</td><td>3.23<small>±1.72</small></td><td>4.62<small>±2.26</small></td><td>1.67<small>±0.82</small></td><td>2.70<small>±3.48</small></td><td>3.54<small>±1.99</small></td></tr>
    </tbody>
  </table>
  </div>
</figure>

PFAD’s best expert is at or near the top for every model. The single-label methods each have a weak spot: CLIP-Dissect drops to an AUC of 0.78 on ViT-B/16, INVERT to 0.73 on DINO, and MILAN trails everywhere. Taking the best of several labels is a generous comparison, so we also looked at the worst expert of each neuron. On average it still scores above chance for every model except ViT-B/16.

The experts are also more monosemantic than the neurons they come from. We computed five standard monosemanticity scores on each neuron and on each of its experts (Figure 5). Four of the five go up, embedding similarity by 40%, and the fifth, MS, barely moves. These scores are measured in SigLIP2, the space PFAD was fit in. In a separate space (InceptionV3 features), three of the gains remain, though they are smaller.

<figure class="neuron-figure" id="mono-fig">
  <div class="nf-hbars" role="img" aria-label="Relative change of five monosemanticity scores from neurons to their PFAD experts: embedding similarity +40.3%, Mono +16.2%, Win Rate +9.0%, Clarity +7.2%, MS −0.6%.">
    <div class="nf-hbar" title="Embedding similarity: +40.3%"><span class="nf-hbar-label">Embedding similarity</span><span class="nf-hbar-track" style="--z:10.00%"><i style="left:10.00%;width:80.60%"></i></span><span class="nf-hbar-value">+40.3%</span></div>
    <div class="nf-hbar" title="Mono: +16.2%"><span class="nf-hbar-label">Mono</span><span class="nf-hbar-track" style="--z:10.00%"><i style="left:10.00%;width:32.40%"></i></span><span class="nf-hbar-value">+16.2%</span></div>
    <div class="nf-hbar" title="Win Rate: +9.0%"><span class="nf-hbar-label">Win Rate</span><span class="nf-hbar-track" style="--z:10.00%"><i style="left:10.00%;width:18.00%"></i></span><span class="nf-hbar-value">+9.0%</span></div>
    <div class="nf-hbar" title="Clarity: +7.2%"><span class="nf-hbar-label">Clarity</span><span class="nf-hbar-track" style="--z:10.00%"><i style="left:10.00%;width:14.40%"></i></span><span class="nf-hbar-value">+7.2%</span></div>
    <div class="nf-hbar nf-neg" title="MS: −0.6%"><span class="nf-hbar-label">MS</span><span class="nf-hbar-track" style="--z:10.00%"><i style="left:8.80%;width:1.20%"></i></span><span class="nf-hbar-value">−0.6%</span></div>
  </div>
  <figcaption><strong>Figure 5.</strong> Monosemanticity scores of PFAD experts relative to the original neurons.</figcaption>
</figure>

## Conclusion {#conclusion}

The strongest images of a neuron are a small and biased sample of what it does. PFAD looks at the whole range of activations, splits the response into a few experts with example images and words, and sums up the result with EDR. The experts depend on the image encoder and on a few fitting choices, so read them as hypotheses to check against the images, not as final labels. And because the gate uses the activation, PFAD describes a neuron on images you already have; it does not predict which expert a new image will use. For the details, the evaluation on synthetic and real neurons, and many more examples, read <a class="paper-link">the full paper on arXiv</a>.

## Notes

:::variable activation Activation y(x)
The neuron’s response to image x, in standard deviations over the training images.
:::

:::variable embedding Embedding z(x)
The image in the space of a fixed encoder (SigLIP2 here).
:::

:::variable direction Expert direction w
The direction in embedding space along which expert k’s estimate grows.
:::

:::variable offset Offset b
Expert k’s baseline estimate.
:::

:::variable assignment Gate h(x, y)
Sends image x to exactly one expert: the one with the smallest squared error on x, adjusted by a prototype penalty and a usage bonus. Because it reads the activation y, it describes images you have; it cannot route a new image on its own.
:::

:::variable loss Loss L_K
The reconstruction loss for K experts: the squared error of every training image under the expert the gate gave it, summed over all images. PFAD lowers it by alternating the gate and ridge refits. The gate also uses prototypes and usage, so a single step is not guaranteed to lower it.
:::

:::variable nexperts Number of experts K
PFAD tries K = 1, 2, 3, … and keeps the smallest K whose held-out R² reaches τ.
:::

:::variable members Images of expert k Rₖ
All images the gate sends to expert k. Expert k is refit by ridge regression on these images only.
:::

:::variable residual Squared error r²ₖ(x)
How far expert k’s estimate is from the activation of x: (y(x) − wₖᵀz(x) − bₖ)². The main part of the gate: without the other two terms, an image simply goes to the expert that predicts it best.
:::

:::variable inter Prototype weight λ_inter
How strongly the gate penalizes an image for resembling other experts’ prototypes. All fits here use λ_inter = 25, the paper’s default. The paper also tests a term that pulls images toward their own expert’s prototype (λ_intra); it is switched off.
:::

:::variable unitembed Unit embedding ẑ(x)
The embedding of x scaled to length 1, so its dot product with a prototype is a cosine similarity.
:::

:::variable prototype Prototype t̂ₗ
What expert ℓ’s strongest images look like: the normalized mean unit embedding of the images with the highest activation currently assigned to ℓ. It is updated after every pass of the gate. Only positive similarity counts, because of the max(0, ·).
:::

:::variable eta Bonus strength η
How large the usage bonus can get, relative to the typical gate score.
:::

:::variable scale Score scale s̄
The mean gate score in the current batch, before the bonus. It puts the bonus on the same scale as the errors.
:::

:::variable deficit Usage deficit δₖ
How far expert k falls short of a minimum share of images ρ: max(0, ρ − qₖ)/ρ, where qₖ is the expert’s smoothed share so far in this pass. It is 0 for experts that already get enough images, so only underused experts get the bonus. This keeps new experts from dying before they find their images.
:::

:::variable tau Target fit τ
PFAD stops adding experts once the held-out R² reaches it.
:::

:::variable similarity Similarity S_π
Usage-weighted similarity between expert representatives.
:::

:::variable usage Usage π
The share of images the gate sends to expert k.
:::

:::variable representative Representative ê
The normalized mean embedding of expert k’s top images.
:::

:::variable spectrum Spectrum p
The eigenvalues of S_π, divided by their sum.
:::
