// Realistic-looking pastes (invented recipes) used by the tests.

// Copied from a Bon Appétit-style recipe page / app: amounts sometimes on their own line.
export const BA_PASTE = `Skip to main content
Bon Appétit
Recipes
Crispy Gochujang Chicken Thighs With Charred Scallions
By Alex Example
December 3, 2025
These sticky, spicy thighs are the weeknight dinner I keep coming back to. My grandmother never made anything like this, but trust me, she would have loved it. Serve with plenty of rice.
Save Story
Advertisement
Ingredients
4 servings
3 Tbsp. gochujang
2 Tbsp. honey
1 Tbsp. Diamond Crystal or 1¾ tsp. Morton kosher salt
2 lb. skinless, boneless chicken thighs
1
bunch scallions, trimmed
1½ cups jasmine rice
1 (14-oz.) can unsweetened coconut milk
4 Tbsp. (½ stick) unsalted butter
2 large eggs
Sauce
¼ cup unseasoned rice vinegar
1 tsp. toasted sesame oil
Preparation
Step 1
Preheat oven to 425°. Whisk gochujang, honey, and salt in a large bowl. Add chicken and toss to coat.
Step 2
Arrange chicken on a rimmed baking sheet. Cut scallions into 1-inch pieces and scatter around. Roast until chicken is cooked through and an instant-read thermometer registers 165°, 20–25 minutes.
Step 3
Meanwhile, bring rice, coconut milk, and 1 cup water to a boil in a medium saucepan.
Step 4
Whisk vinegar and sesame oil in a small bowl. Serve chicken over rice, drizzled with sauce.
Do ahead: Sauce can be made 3 days ahead. Cover and chill.
How would you rate Crispy Gochujang Chicken Thighs With Charred Scallions?
Leave a Review
Photograph by Somebody, Food Styling by Someone Else`;

// Copied from a food blog: nav, life story, ads, a WP-Recipe-Maker style card, nutrition, comments.
export const BLOG_PASTE = `Skip to content
Menu
Home » Recipes » Desserts
Brown Butter Chocolate Chip Cookies
Posted on March 2, 2025 by Jamie | 214 Comments
This post may contain affiliate links. Please read our disclosure policy.
Jump to Recipe Print Recipe
Let me tell you about the summer I spent baking cookies every single day. It started when my neighbour brought over a plate of the most amazing cookies, and I simply had to recreate them.
Ingredients you'll need
Butter: browning it gives a nutty, toffee flavour that makes these special.
Flour: plain all-purpose flour is all you need here.
Advertisement
Why you'll love this recipe
They are chewy, crispy and gooey all at once!
Brown Butter Chocolate Chip Cookies
5 from 87 votes
Print Pin Rate
Prep Time 15 minutes
Cook Time 12 minutes
Servings 24 cookies
Calories 210kcal
Author Jamie
Equipment
9x13 inch baking pan
Ingredients
US Customary - Metric
1x2x3x
▢ 1 cup (2 sticks) unsalted butter
▢ 2 ¼ cups all-purpose flour
▢ 1 teaspoon baking soda
▢ 1 tsp fine sea salt
▢ 1 cup packed light brown sugar
▢ ½ cup granulated sugar
▢ 2 large eggs room temperature
▢ 1 tablespoon vanilla extract
▢ 12 oz semisweet chocolate chips
▢ 1/2 cup chopped walnuts optional
For the topping
▢ Flaky sea salt
Instructions
Preheat the oven to 350°F (180°C). Line two baking sheets with parchment paper.
Melt the butter in a saucepan over medium heat and cook until browned, about 5 minutes. Pour into a large bowl and cool for 10 minutes.
Whisk the flour, baking soda and salt together in a medium bowl.
Beat the sugars into the butter, then add the eggs and vanilla. Stir in the flour mixture, then fold in the chocolate chips and walnuts.
Scoop 2-tablespoon balls of dough onto the sheets, 2 inches apart. Bake for 10 to 12 minutes, until golden at the edges.
Notes
Dough can be frozen for up to 3 months.
Nutrition
Calories: 210kcal | Carbohydrates: 27g | Protein: 2g | Fat: 11g
Did you make this recipe?
Tag us on Instagram!
214 Comments
Sarah says: These were amazing, I used 2 cups of flour instead!`;

// A page's HTML (e.g. "view source"), with schema.org JSON-LD.
export const JSONLD_HTML = `<!doctype html><html><head><title>Lemon Pasta | Some Site</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","@id":"https://example.com/lemon-pasta/"},
{"@type":"Recipe","name":"Creamy Lemon Pasta","url":"https://example.com/lemon-pasta/","recipeYield":["4","4 servings"],
"recipeIngredient":["1 lb. spaghetti","&frac12; cup heavy cream","2 Tbsp. unsalted butter","1 cup finely grated Parmesan (about 3 oz.)","2 lemons, zested and juiced"],
"recipeInstructions":[{"@type":"HowToStep","text":"Cook pasta in a large pot of salted boiling water until al dente; reserve 1 cup pasta water."},
{"@type":"HowToSection","name":"Make the sauce","itemListElement":[{"@type":"HowToStep","text":"Heat cream and butter in a 12&quot; skillet over medium heat."},{"@type":"HowToStep","text":"Add pasta, Parmesan, lemon zest and juice; toss, adding pasta water as needed."}]}]}]}
</script></head><body><div class="ad">Advertisement</div><p>Story story story</p></body></html>`;

// Plain list with no headers at all.
export const HEADERLESS = `Quick Tomato Soup
2 tbsp olive oil
1 onion, chopped
2 (28-oz.) cans whole peeled tomatoes
2 cups vegetable stock
Heat the oil in a large pot over medium heat and cook the onion until soft, about 8 minutes.
Add the tomatoes and stock, bring to a simmer and cook for 20 minutes, then blend until smooth.`;
