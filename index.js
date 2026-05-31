const dns = require("node:dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const { log } = require("node:console");
const app = express();
dotenv.config();

const uri = process.env.MONGODB_URI;

app.use(cors());
app.use(express.json());

const PORT = 5001;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();
    const db = client.db("rich_look");
    const productCollection = db.collection("allProducts");
    const cartCollection = db.collection("shoppingCart");

    app.patch("/shoppingCart/quantity", async (req, res) => {
      const { userId, productId, type } = req.body;

      const incValue = type === "increase" ? 1 : -1;

      const result = await cartCollection.updateOne(
        {
          userId,
          "items.productId": productId,
        },
        {
          $inc: {
            "items.$.quantity": incValue,
          },
        },
      );

      res.send(result);
    });

    app.delete("/shoppingCart/:id", async (req, res) => {
      const { id } = req.params;
      const query = {
        "items.productId": id,
      };

      const updateDoc = {
        $pull: {
          items: {
            productId: id,
          },
        },
      };

      console.log(updateDoc);

      const result = await cartCollection.updateOne(query, updateDoc);
      res.send(result);
    });

    app.get("/shoppingCart/:userId", async (req, res) => {
      const userId = req.params.userId;
      const result = await cartCollection.findOne({
        userId,
      });
      res.send(result);
    });

    app.get("/shoppingCart", async (req, res) => {
      const result = await cartCollection.find().toArray();
      res.send(result);
    });

    // Store cart data in cartCollection database :
    app.post("/shoppingCart", async (req, res) => {
      try {
        const { userId, item } = req.body;
        const existingCart = await cartCollection.findOne({
          userId,
        });
        // Cart already Exists :
        if (existingCart) {
          const existingProduct = existingCart.items.find(
            (product) =>
              product.productId === item.productId &&
              product.name === item.name,
          );
          if (existingProduct) {
            //// Get Update cart quantity :
            await cartCollection.updateOne(
              { userId, "items.productId": item.productId },
              {
                $inc: {
                  "items.$.quantity": item.quantity,
                },
                $set: {
                  updateAt: new Date(),
                },
              },
            );

            // Get updated cart
            const updatedCart = await cartCollection.findOne({
              userId,
            });

            // Calculate total
            const totalPrice = updatedCart.items.reduce(
              (sum, product) => sum + Number(product.price) * product.quantity,
              0,
            );

            // Save totalPrice
            await cartCollection.updateOne(
              { userId },
              {
                $set: {
                  totalPrice,
                },
              },
            );

            return res.send({
              success: true,
              message: "Quantity Update",
            });
          }

          // New Product -> Push into items
          await cartCollection.updateOne(
            { userId },
            {
              $push: {
                items: item,
              },
              $set: {
                updateAt: new Date(),
              },
            },
          );

          // Get updated cart
          const updatedCart = await cartCollection.findOne({
            userId,
          });

          // Calculate total
          const totalPrice = updatedCart.items.reduce(
            (sum, product) => sum + Number(product.price) * product.quantity,
            0,
          );

          // Save totalPrice
          await cartCollection.updateOne(
            { userId },
            {
              $set: {
                totalPrice,
              },
            },
          );

          return res.send({
            success: true,
            message: "Item Added",
          });
        }

        const totalPrice = Number(item.price) * item.quantity;

        await cartCollection.insertOne({
          userId,
          items: [item],
          totalPrice,
          updateAt: new Date(),
        });
        res.send({
          success: true,
          message: "Cart Created",
        });
      } catch (error) {
        console.log(error);

        res.status(500).send({
          success: false,
          message: "Server Error",
        });
      }
    });

    app.get("/shop", async (req, res) => {
      try {
        const searchValue = req.query.search || "";

        const query = {
          $or: [
            { productName: { $regex: searchValue, $options: "i" } },
            { category: { $regex: searchValue, $options: "i" } },
            { material: { $regex: searchValue, $options: "i" } },
          ],
        };

        const sort = req.query.sort;
        let sortOption = {};
        // newest first
        if (sort === "newest") {
          sortOption = { departureDate: -1 };
        }

        // price low to high
        else if (sort === "lowToHigh") {
          sortOption = { price: 1 };
        }

        // price high to low
        else if (sort === "highToLow") {
          sortOption = { price: -1 };
        }

        // best seller
        else if (sort === "bestSeller") {
          sortOption = { sold: -1 };
        }

        const result = await productCollection
          .find(query)
          .sort(sortOption)
          .toArray();

        res.send(result);
      } catch (error) {
        console.log(error);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // Shop Id or Details page :
    app.get("/shop/:id", async (req, res) => {
      const { id } = req.params;
      const query = { _id: new ObjectId(id) };
      const result = await productCollection.findOne(query);
      res.json(result);
      console.log(query, result);
    });

    // Shop or all  Products :
    app.get("/shop", async (req, res) => {
      console.log("shop is connected to the server...");
      const result = await productCollection.find().toArray();
      res.json(result);
    });

    // add-product page :
    app.post("/shop", async (req, res) => {
      const productsData = req.body;
      console.log(productsData);
      const result = await productCollection.insertOne(productsData);
      res.json(result);
      res.send({
        success: true,
      });
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!",
    );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("The Server Is Connected...");
});
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
